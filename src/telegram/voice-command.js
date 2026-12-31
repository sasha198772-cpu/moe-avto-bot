import { parseMileage } from "../domain/parse-mileage.js";

const CATEGORY_ALIASES = [
  { category: "fuel", words: ["топливо", "бензин", "дизель", "заправ", "жанармай", "отын", "fuel", "petrol", "diesel", "gas", "gasoline", "refuel"] },
  { category: "repair", words: ["ремонт", "жөндеу", "repair", "механик", "mechanic", "workshop", "suspension", "brakes", "engine", "bodywork", "ходов", "подвес", "жүріс бөлігі", "двигател", "тормоз", "сварк", "электрик"] },
  { category: "parts", words: ["запчаст", "детал", "бөлшек", "parts", "spare part", "аккумулятор", "фильтр", "резин", "шины", "колодк", "генератор", "стартер", "battery", "filter", "tyres", "tires", "brake pads", "alternator"] },
  { category: "other", words: ["другое", "прочее", "басқа", "other", "мойк", "парков", "эвакуатор", "штраф", "car wash", "parking", "towing", "tow"] }
];

const hasAny = (value, words) => words.some((word) => value.includes(word));

const NUMBER_WORDS = {
  ноль: 0, один: 1, одна: 1, одно: 1, одинна: 1, два: 2, две: 2, три: 3, четыре: 4,
  пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10,
  одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15,
  шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19,
  двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60,
  семьдесят: 70, восемьдесят: 80, девяносто: 90,
  сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500,
  шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900,
  бір: 1, екі: 2, үш: 3, төрт: 4, бес: 5, алты: 6, жеті: 7, сегіз: 8, тоғыз: 9,
  он: 10, жиырма: 20, отыз: 30, қырық: 40, елу: 50, алпыс: 60,
  жетпіс: 70, сексен: 80, тоқсан: 90, жүз: 100,
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90, hundred: 100
};
const THOUSAND_WORDS = new Set(["тысяча", "тысячи", "тысяч", "тыс", "мың", "thousand"]);
const MILLION_WORDS = new Set(["миллион", "миллиона", "миллионов", "million"]);

function normalizeTranscript(value, correctionRules = []) {
  let normalized = String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[ё]/g, "е")
    .replace(/['’‘`]/g, " ")
    .replace(/[.,!?;:()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const rule of correctionRules) {
    const from = String(rule?.from_word || "").trim();
    const to = String(rule?.to_word || "").trim();
    if (!from || !to || from.toLocaleLowerCase() === to.toLocaleLowerCase()) continue;
    const escaped = from.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
    normalized = normalized.replace(new RegExp("(^|[^\\p{L}\\p{N}_])" + escaped + "(?=$|[^\\p{L}\\p{N}_])", "giu"), (_, prefix) => prefix + to.toLocaleLowerCase());
  }
  return normalized;
}

function parseSpokenNumber(value) {
  const tokens = normalizeTranscript(value).split(" ");
  let current = 0;
  let total = 0;
  let found = false;

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      current += Number(token);
      found = true;
    } else if (Object.hasOwn(NUMBER_WORDS, token)) {
      const number = NUMBER_WORDS[token];
      current = number === 100 ? (current || 1) * 100 : current + number;
      found = true;
    } else if (THOUSAND_WORDS.has(token)) {
      total += (current || 1) * 1000;
      current = 0;
      found = true;
    } else if (MILLION_WORDS.has(token)) {
      total += (current || 1) * 1000000;
      current = 0;
      found = true;
    }
  }

  const result = total + current;
  return found && Number.isSafeInteger(result) && result > 0 ? result : null;
}

function formatIsoDateAsLegacy(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ""));
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) return null;
  return match[3] + "." + match[2] + "." + match[1];
}


const DOCUMENT_MONTHS = new Map([
  ["января",1],["январь",1],["январе",1],["янв",1],["февраля",2],["февраль",2],["феврале",2],["фев",2],
  ["марта",3],["март",3],["марте",3],["мар",3],["апреля",4],["апрель",4],["апреле",4],["апр",4],
  ["мая",5],["май",5],["мае",5],["июня",6],["июнь",6],["июне",6],["июн",6],
  ["июля",7],["июль",7],["июле",7],["июл",7],["августа",8],["август",8],["августе",8],["авг",8],
  ["сентября",9],["сентябрь",9],["сентябре",9],["сен",9],["октября",10],["октябрь",10],["октябре",10],["окт",10],
  ["ноября",11],["ноябрь",11],["ноябре",11],["ноя",11],["декабря",12],["декабрь",12],["декабре",12],["дек",12],
  ["қаңтар",1],["ақпан",2],["наурыз",3],["сәуір",4],["мамыр",5],["маусым",6],["шілде",7],["тамыз",8],
  ["қыркүйек",9],["қазан",10],["қараша",11],["желтоқсан",12],
  ["january",1],["jan",1],["february",2],["feb",2],["march",3],["mar",3],["april",4],["apr",4],
  ["may",5],["june",6],["jun",6],["july",7],["jul",7],["august",8],["aug",8],["september",9],["sep",9],["sept",9],
  ["october",10],["oct",10],["november",11],["nov",11],["december",12],["dec",12]
]);

function parseDocumentExpiryDate(transcript) {
  const raw = String(transcript || "").normalize("NFKC").toLocaleLowerCase().replace(/[ё]/g, "е");
  let day, month, year;
  const numericDmy = raw.match(/(?:^|\s)(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?=$|[\s,!?;:.)])/u);
  const numericYmd = raw.match(/(?:^|\s)(\d{4})-(\d{1,2})-(\d{1,2})(?=$|[\s,!?;:.)])/u);
  if (numericDmy) {
    day = Number(numericDmy[1]); month = Number(numericDmy[2]); year = Number(numericDmy[3]);
  } else if (numericYmd) {
    year = Number(numericYmd[1]); month = Number(numericYmd[2]); day = Number(numericYmd[3]);
  } else {
    const normalized = normalizeTranscript(raw);
    const monthNames = [...DOCUMENT_MONTHS.keys()].sort((a, b) => b.length - a.length);
    const match = normalized.match(new RegExp("(?:^|\\s)(\\d{1,2})\\s+(" + monthNames.join("|") + ")\\s+(\\d{4})(?=\\s|$)", "u"));
    if (!match) return { isoDate: null, found: false, invalid: false };
    day = Number(match[1]); month = DOCUMENT_MONTHS.get(match[2]); year = Number(match[3]);
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  const valid = Number.isInteger(year) && year >= 1900 && year <= 2100 &&
    parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
  return {
    isoDate: valid ? String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0") : null,
    found: true,
    invalid: !valid
  };
}

function resolveExpenseDate(transcript, todayIso) {
  const normalized = normalizeTranscript(transcript);
  const today = formatIsoDateAsLegacy(todayIso);
  if (!today) return { date: null, needsClarification: false, explicitDate: null };

  const explicit = String(transcript || "").match(/(?:^|\s)(\d{1,2}[./-]\d{1,2}[./-]\d{4})(?=\s|$)/);
  if (explicit) {
    const parts = explicit[1].split(/[./-]/);
    const day = Number(parts[0]);
    const month = Number(parts[1]);
    const year = Number(parts[2]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    const valid = parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
    return {
      date: valid ? String(day).padStart(2, "0") + "." + String(month).padStart(2, "0") + "." + year : null,
      needsClarification: !valid,
      explicitDate: explicit[1]
    };
  }

  if (hasAny(normalized, ["позавчера", "алдыңғы күні", "the day before yesterday"])) {
    const date = new Date(Date.parse(todayIso + "T00:00:00Z") - 2 * 86400000);
    return { date: date.toISOString().slice(8, 10) + "." + date.toISOString().slice(5, 7) + "." + date.toISOString().slice(0, 4), needsClarification: false, explicitDate: null };
  }
  if (hasAny(normalized, ["вчера", "кеше", "yesterday"])) {
    const date = new Date(Date.parse(todayIso + "T00:00:00Z") - 86400000);
    return { date: date.toISOString().slice(8, 10) + "." + date.toISOString().slice(5, 7) + "." + date.toISOString().slice(0, 4), needsClarification: false, explicitDate: null };
  }
  if (hasAny(normalized, ["сегодня", "бүгін", "today"])) {
    return { date: today, needsClarification: false, explicitDate: null };
  }
  if (hasAny(normalized, ["прошлой неделе", "на прошлой неделе", "өткен аптада", "last week", "last month", "в прошлом месяце"])) {
    return { date: null, needsClarification: true, explicitDate: null };
  }
  return { date: today, needsClarification: false, explicitDate: null };
}

function findAmount(value) {
  const thousandMatch = value.match(/(?:^|\s)(\d{1,6})\s*(тыс(?:яч(?:а|и)?)?|мың|мын|thousand|к|k)(?=\s|$)/u);
  if (thousandMatch) {
    const amount = Number(thousandMatch[1]) * 1000;
    if (Number.isSafeInteger(amount) && amount > 0) return amount;
  }

  const millionMatch = value.match(/(?:^|\s)(\d{1,4})\s*(млн(?:а|ов)?|миллион(?:а|ов)?|million)(?=\s|$)/u);
  if (millionMatch) {
    const amount = Number(millionMatch[1]) * 1000000;
    if (Number.isSafeInteger(amount) && amount > 0) return amount;
  }

  // Do not read the numeric part of colloquial money units as a literal amount.
  // The multilingual AI fallback resolves these forms in context or asks for clarification.
  if (/(?:^|\s)\d+(?:[.,]\d+)?\s*(?:косар\p{L}*|касар\p{L}*|тыщ\p{L}*|сотк\p{L}*|полтинник\p{L}*|полтос\p{L}*|лям\p{L}*|grand|bucks?)/u.test(value)) {
    return null;
  }

  // A quantity such as "40 liters" is not the money amount. Remove
  // numeric volume quantities before looking for the expense amount.
  const withoutVolumeQuantities = value.replace(
    /(?:^|\s)\d+(?:[.,]\d+)?\s*(?:л|литр(?:а|ов|ы)?|литров|l|liters?|litres?)(?=$|\s|[.,!?])/giu,
    " "
  );
  const matches = withoutVolumeQuantities.match(/(?:^|\s)(\d{1,3}(?:[\s.-]\d{3})+|\d+)(?:\s|$)/g) || [];
  for (const match of matches) {
    const amount = Number(match.replace(/[^\d]/g, ""));
    if (Number.isSafeInteger(amount) && amount > 0) return amount;
  }
  return parseSpokenNumber(withoutVolumeQuantities);
}
function findCurrencyAmount(value) {
  // Currency names are reliable money markers across Russian, Kazakh and English.
  // Accept common inflections and spoken/abbreviated forms, regardless of word order.
  const currencyPattern = /(?:^|\s)(?:тенге(?:м|ге|ні|ден)?|теңге(?:м|ге|ні|ден)?|тг|kzt|tenge(?:s)?|₸)(?=$|\s)/u;
  const currencyMatch = currencyPattern.exec(value);
  if (!currencyMatch) return null;

  const before = value.slice(0, currencyMatch.index).trim().split(/\s+/u);
  const after = value.slice(currencyMatch.index + currencyMatch[0].length).trim().split(/\s+/u);
  const priceCue = /^(?:за|цена|стоимость|обошлось|заплатил|отдал|вышло|потратил|құны|ақысы|төледім|бердім|шықты|cost|price|paid|spent|for)$/u;
  const cueIndex = before.findLastIndex((token) => priceCue.test(token));
  const candidates = [];

  if (cueIndex >= 0) candidates.push(before.slice(cueIndex + 1).join(" "));
  candidates.push(before.slice(-6).join(" "));
  if (after.length) candidates.push(after.slice(0, 4).join(" "));

  for (const candidate of candidates) {
    const amount = findAmount(candidate);
    if (amount !== null) return amount;
  }
  return null;
}

function findCategory(value) {
  return CATEGORY_ALIASES.find(({ words }) => hasAny(value, words))?.category || null;
}

/**
 * Deterministic first-pass intent parser. It never writes to D1 or executes actions.
 * Every mutating intent is returned as a proposal for a later confirmation flow.
 */
export function parseVoiceCommand(transcript, locale = "ru", todayIso = null, correctionRules = []) {
  const normalized = normalizeTranscript(transcript, correctionRules);
  if (!normalized) return { intent: "unknown", status: "unrecognized", confidence: 0 };

  if (hasAny(normalized, ["покажи словарь исправлений", "мои исправления", "список исправлений", "show my voice corrections", "list voice corrections"])) {
    return { intent: "list_voice_corrections", status: "ready", confidence: 0.99 };
  }
  const saveCorrection = String(transcript || "").match(/^(?:запомни|сохрани) исправление\s+(.+?)\s+(?:на|как|->|=>)\s+(.+)$/iu)
    || String(transcript || "").match(/^remember correction\s+(.+?)\s+(?:as|to|->|=>)\s+(.+)$/iu);
  if (saveCorrection) {
    const fromWord = saveCorrection[1].trim();
    const toWord = saveCorrection[2].trim();
    if (/^[\p{L}\p{N}_-]{2,40}$/u.test(fromWord) && /^[\p{L}\p{N}_-]{2,40}$/u.test(toWord) && normalizeTranscript(fromWord) !== normalizeTranscript(toWord)) {
      return { intent: "save_voice_correction", status: "ready", confidence: 0.99, data: { from_word: fromWord, to_word: toWord } };
    }
  }
  const deleteCorrection = normalized.match(/^(?:удали|удалить) правило(?: исправления)?\s*(\d+)$/u)
    || normalized.match(/^delete correction(?: rule)?\s*(\d+)$/u);
  if (deleteCorrection) return { intent: "delete_voice_correction", status: "ready", confidence: 0.99, data: { id: Number(deleteCorrection[1]) } };

  if (hasAny(normalized, ["добавить автомобиль", "добавь автомобиль", "add vehicle", "көлік қос"])) {
    return { intent: "vehicle_registration", status: "unsupported_voice", confidence: 1 };
  }

  if (hasAny(normalized, ["удали все данные", "удалить аккаунт", "delete account", "удали автомобиль", "удалить автомобиль"])) {
    return { intent: "destructive_action", status: "requires_manual_flow", confidence: 1 };
  }

  if (hasAny(normalized, ["итоги расходов", "сумма расходов", "расходы за месяц", "expense totals", "total expenses"])) {
    return { intent: "expense_totals", status: "ready", confidence: 0.95 };
  }
  if (hasAny(normalized, ["список расходов", "история расходов", "покажи расходы", "expense history", "show expenses"])) {
    return { intent: "expense_history", status: "ready", confidence: 0.95 };
  }
  // Detect document creation before generic document-list and expiry wording.
  // The parser only proposes a record; the Worker asks for explicit confirmation before D1 writes.
  const insuranceRequested = hasAny(normalized, [
    "страхов", "осаго", "полис", "сақтандыру", "insurance", "policy"
  ]);
  const inspectionRequested = hasAny(normalized, [
    "техосмотр", "тех осмотр", "тихосмотр", "техосматр", "техническ", "осмотр",
    "техникалық байқа", "техникалық тексер", "көлікті тексеру",
    "inspection", "vehicle inspection", "roadworthiness", "mot"
  ]);
  const licenseRequested = hasAny(normalized, [
    "водительск", "водительские права", "водительское удостоверение", "права", "прав", "удостоверение водителя",
    "жүргізуші куәлігі", "жүргізуші куәлік", "куәлік жүргізуші", "жүргізуші куәлігінің", "куәліктің",
    "driver's license", "driver s license", "drivers license", "driving licence", "driving license", "driver license", "licence", "license"
  ]);
  const explicitAddDocumentRequested = hasAny(normalized, [
    "добавь документ", "добавить документ", "сохрани документ", "запиши документ", "сохрани документ автомобиля", "добавь документ автомобиля", "add a document", "save a document", "save vehicle document",
    "құжат қос", "құжатты қос", "құжатты сақта", "құжат енгіз",
    "add document", "save document", "store a document"
  ]);
  // Match command verbs as complete words: "сақтандыру" (insurance) must
  // never be mistaken for "сақта" (save).
  const addVerb = /(?:^|\s)(?:добавь|добавить|запиши|сохрани|внеси|оформи|қос|қосып|қосу|сақта|сақтап|сақтау|енгіз|енгізіп|енгізу|тірке|тіркеп|тіркеу|add|save|register)(?=$|\s)/u.test(normalized);
  const addDocumentRequested = explicitAddDocumentRequested || (addVerb && (insuranceRequested || inspectionRequested || licenseRequested));
  if (addDocumentRequested) {
    const documentType = insuranceRequested ? "insurance" : inspectionRequested ? "inspection" : licenseRequested ? "license" : null;
    const expiry = parseDocumentExpiryDate(transcript);
    if (documentType && expiry.found && !expiry.invalid) {
      return { intent: "add_document", status: "ready", confidence: 0.98, data: { document_type: documentType, expiry_date: expiry.isoDate } };
    }
    return { intent: "add_document", status: "ready", confidence: 0.95 };
  }
  const oilChangeTopic = hasAny(normalized, [
    "масл", "oil", "oil change", "oil replacement", "май", "май ауыстыру", "майды ауыстыр", "май алмастыр"
  ]);
  const oilChangeQuestion = hasAny(normalized, [
    // Russian: accept short, conversational and inverted question forms too.
    "сколько осталось", "сколько до", "осталось до", "когда менять", "когда следующ",
    "когда замена", "замена масла когда", "когда пора", "пора менять", "когда нужно менять",
    "через сколько", "когда будет замена", "когда мне менять",
    // Kazakh: natural questions about when the oil needs changing.
    "қанша км қал", "қанша уақыт қал", "қашан ауыстыру", "қашан май ауыстыру",
    "майды қашан", "май қашан", "май ауыстыру қашан", "келесі май ауыстыру",
    "май ауыстыратын уақыт", "май ауыстыру керек қашан",
    // English: common natural variants.
    "how many", "how long until", "how much longer until", "when should", "when do i",
    "when is the next", "when s the next", "until the next", "when is my oil change", "when s my oil change", "when s the next oil change",
    "when to change", "when do i need to change", "when is it time to change",
    "time for an oil change", "due for an oil change"
  ]);
  if (oilChangeTopic && oilChangeQuestion) {
    return { intent: "oil_change_status", status: "ready", confidence: 0.9 };
  }

  const expiryRequested = hasAny(normalized, [
    "когда заканч", "когда истека", "заканчивается", "заканчиваются", "законч", "кончат", "кончится", "кончатся",
    "истекает", "истеч", "до какого числа", "до какого срока", "действует до", "действуют до",
    "срок", "срок действия", "срок годности", "годност", "действительн", "дата окончания", "дата истечения",
    "сколько действует", "когда нужно продлевать", "когда продлевать",
    "қашан аяқтал", "қашан біт", "қай күнге дейін", "мерзімі қашан", "мерзімі қашан біт",
    "қашан жаңарту", "қанша уақыт жарамды", "қашан бітеді", "бітетін", "аяқталатын", "жарамдылық мерзімі",
    "мерзімі аяқтал", "мерзімі біткен", "куәліктің мерзімі", "мерзім", "сақтандыру мерзімі", "техникалық байқау мерзімі",
    "окончан", "действуют", "когда действ", "сколько осталось до окончан",
    "қашан аяқтал", "қашан біт", "қай күнге дейін", "мерзімі қашан", "мерзімі қашан біт",
    "when does", "when is", "when will", "when expires", "when does it expire", "when does it end", "when will it end",
    "expiration date", "expiry date", "validity period", "how long is", "how long does it last",
    "insurance expiry", "insurance expiration", "inspection expiry", "expiry", "expiration", "valid until", "expires"
  ]);
  if (insuranceRequested && (expiryRequested || hasAny(normalized, ["страховка когда", "insurance when", "сақтандыру қашан"]))) {
    return { intent: "document_expiry", status: "ready", confidence: 0.9, data: { document_type: "insurance" } };
  }
  if (inspectionRequested && (expiryRequested || hasAny(normalized, ["техосмотр когда", "inspection when", "техникалық байқау қашан"]))) {
    return { intent: "document_expiry", status: "ready", confidence: 0.9, data: { document_type: "inspection" } };
  }
  if (licenseRequested && (expiryRequested || hasAny(normalized, [
    "права когда", "водительские права когда", "права действуют", "когда кончатся права",
    "когда кончится водительское удостоверение", "срок годности прав", "срок годности водительского удостоверения",
    "когда заканчиваются права", "до какого числа права", "driver s license when",
    "driving license expiry", "driving licence expiry", "license expiration date", "when does my license end",
    "жүргізуші куәлігі қашан", "куәліктің жарамдылық мерзімі", "жүргізуші куәлігінің мерзімі"
  ]))) {
    return { intent: "document_expiry", status: "ready", confidence: 0.9, data: { document_type: "license" } };
  }

  // An expiry question without a document subject is incomplete. Never guess which document the user means.
  if (expiryRequested) {
    return { intent: "document_expiry", status: "needs_clarification", confidence: 0.65, missing: ["document_type"] };
  }

  if (hasAny(normalized, [
    "список документов", "покажи документы", "документы", "мои документы",
    "покажи все документы", "покажи мне все документы", "покажи мне документы", "все документы", "какие документы", "документы автомобиля",
    "құжаттар", "құжаттарды көрсет", "құжаттарымды көрсет", "барлық құжаттар",
    "document list", "show documents", "my documents", "list my documents",
    "show all documents", "vehicle documents"
  ])) {
    return { intent: "document_list", status: "ready", confidence: 0.95 };
  }
  if (hasAny(normalized, ["напоминания", "список напоминаний", "покажи напоминания", "reminder list", "show reminders"])) {
    return { intent: "reminder_list", status: "ready", confidence: 0.95 };
  }
  if (hasAny(normalized, ["история обслуживания", "история ремонта", "service history", "maintenance history"])) {
    return { intent: "service_history", status: "ready", confidence: 0.95 };
  }
  if (hasAny(normalized, ["сменить автомобиль", "переключить автомобиль", "switch vehicle", "көлікті ауыстыру"])) {
    return { intent: "switch_vehicle", status: "ready", confidence: 0.9 };
  }
  const languageChangeRequested = hasAny(normalized, [
    "сменить язык", "изменить язык", "переключить язык", "переключи язык", "переключись на",
    "change language", "switch language", "switch to", "change to", "тілді өзгерту",
    "тілді ауыстыру", "тілге ауыс", "сөйле"
  ]);
  if (languageChangeRequested) {
    const targetLanguage = hasAny(normalized, ["казахский", "казахша", "қазақша", "қазақ тілі", "kazakh"])
      ? "kk"
      : hasAny(normalized, ["русский", "по русски", "орысша", "russian"])
        ? "ru"
        : hasAny(normalized, ["английский", "по английски", "ағылшынша", "english"])
          ? "en"
          : null;
    return targetLanguage
      ? { intent: "set_language", status: "ready", confidence: 0.95, data: { language: targetLanguage } }
      : { intent: "change_language", status: "ready", confidence: 0.9 };
  }

  const incrementalDistanceLanguage = hasAny(normalized, [
    "проехал", "проехала", "накатал", "накатала", "прибавь", "прибавилось", "плюс", "добавь к пробегу",
    "увеличь пробег", "добавь", "добавить", "drove", "drive", "add", "increase mileage",
    "жүрдім", "жүріп өттім", "қосып жаз", "қосу", "қос"
  ]);
  const distanceUnit = hasAny(normalized, ["км", "километр", "шақырым", "km", "kilometer"]);
  const mileageReference = hasAny(normalized, ["пробег", "одометр", "километраж", "жүріс", "mileage", "odometer"]);
  if (incrementalDistanceLanguage && (distanceUnit || mileageReference)) {
    const distanceMatch = normalized.match(/(?:^|\s)(\d{1,3}(?:[\s.-]\d{1,3})+|\d+)(?:\s|$)/);
    const numericDistance = distanceMatch ? parseMileage(distanceMatch[1]) : NaN;
    const distanceKm = Number.isSafeInteger(numericDistance) ? numericDistance : parseSpokenNumber(normalized);
    return Number.isSafeInteger(distanceKm) && distanceKm > 0
      ? { intent: "increment_mileage", status: "needs_confirmation", confidence: 0.85, data: { distance_km: distanceKm } }
      : { intent: "increment_mileage", status: "needs_clarification", confidence: 0.65, missing: ["distance_km"] };
  }

  if (hasAny(normalized, ["пробег", "одометр", "километраж", "жүріс", "mileage", "odometer"])) {
    const numberMatch = normalized.match(/(?:^|\s)(\d{1,3}(?:[\s.-]\d{1,3})+|\d+)(?:\s|$)/);
    const numericMileage = numberMatch ? Number(numberMatch[1].replace(/[^\d]/g, "")) : NaN;
    const mileage = Number.isSafeInteger(numericMileage) ? numericMileage : parseSpokenNumber(normalized);
    return Number.isSafeInteger(mileage) && mileage >= 0
      ? { intent: "update_mileage", status: "needs_confirmation", confidence: 0.85, data: { mileage } }
      : { intent: "update_mileage", status: "needs_clarification", confidence: 0.65, missing: ["mileage"] };
  }

  const maintenanceRequested = hasAny(normalized, [
    "обслуживание", "замена масла", "замену масла", "заменил масло",
    "поменял масло", "масло поменял", "поменял фильтр", "заменил фильтр", "техобслуживание",
    "maintenance", "service", "oil change", "changed the oil", "change the oil", "replaced the oil", "oil replacement", "май ауыстыру", "май ауыстыр", "майды ауыстыр", "май алмастыр"
  ]);
  if (maintenanceRequested) {
    const intervalMatch = normalized.match(/(?:через|каждые|интервал(?:ом)?|every|in)\s+(?:на\s+)?(.+?)(?=\s*(?:км|километр(?:а|ов)?|шақырым|km|$))/u);
    const intervalText = intervalMatch?.[1]?.trim() || "";
    const numericInterval = intervalText.match(/(?:^|\s)(\d{1,3}(?:[\s.-]\d{3})+|\d+)(?:\s|$)/u);
    const intervalMultiplier = /(?:тыс(?:яч[аи]?)?|мың|thousand)/u.test(intervalText) ? 1000 : 1;
    const intervalKm = intervalMatch
      ? (numericInterval ? parseMileage(numericInterval[1]) * intervalMultiplier : parseSpokenNumber(intervalText))
      : null;
    const costMatch = normalized.match(/(?:^|\s)(?:цена|стоимость|обошлось|заплатил|за|cost|price)(?=\s|$)\s*(?:в\s+|:\s*)?(.+)$/u);
    const cost = costMatch
      ? (findAmount(costMatch[1]) || parseSpokenNumber(costMatch[1]))
      : findCurrencyAmount(normalized);
    const missing = [];
    if (intervalMatch && (!Number.isSafeInteger(intervalKm) || intervalKm < 1000 || intervalKm > 50000)) missing.push("interval_km");
    const serviceName = hasAny(normalized, ["масл", "oil", "май"]) ? "Замена масла" : String(transcript).trim();
    const serviceDate = resolveExpenseDate(transcript, todayIso);
    if (serviceDate.needsClarification) missing.push("service_date");
    return {
      intent: "add_maintenance",
      status: missing.length ? "needs_clarification" : "needs_confirmation",
      confidence: missing.length ? 0.65 : 0.85,
      data: {
        service_name: serviceName,
        ...(serviceDate.date ? { service_date: serviceDate.date } : {}),
        ...(cost !== null ? { cost } : {}),
        ...(intervalMatch ? { interval_km: intervalKm } : {})
      },
      missing
    };
  }

  const detectedExpenseCategory = findCategory(normalized);
  const expenseIntentCue = hasAny(normalized, [
    "расход", "потратил", "потратила", "вбухал", "вбухала",
    "вложил", "вложила", "истратил", "истратила", "отдал", "отдала",
    "оплатил", "оплатила", "заплатил", "заплатила", "купил", "купила",
    "ушло", "ушел", "вылез", "вылезло", "обошлось", "обошлась",
    "шығын", "жұмса", "шығындал", "төле", "бердім", "құйдым", "сатып ал", "ақша кет",
    "spent", "spend", "paid", "pay", "bought", "purchased", "purchase", "expense", "cost", "invested"
  ]);
  const expenseDate = resolveExpenseDate(transcript, todayIso);
  const amountSource = expenseDate.explicitDate
    ? normalizeTranscript(String(transcript).replace(expenseDate.explicitDate, " "))
    : normalized;
  const foreignCurrencyMention = /(?:\b(?:usd|dollars?|rub(?:le|les)?|руб(?:ль|ля|лей)?|eur|euros?|gbp|pounds?)\b|[$€£¥])/iu.test(normalized);
  const amount = foreignCurrencyMention ? null : findAmount(amountSource);
  const colloquialMoneyCue = /(?:косар\p{L}*|касар\p{L}*|тыщ\p{L}*|сотк\p{L}*|полтин\p{L}*|полтос\p{L}*|лям\p{L}*|grand|bucks?)/u.test(normalized);
  if (expenseIntentCue || (detectedExpenseCategory && (amount !== null || colloquialMoneyCue))) {
    const missing = [];
    if (!amount) missing.push("amount");
    if (expenseDate.needsClarification) missing.push("date");
    return {
      intent: "add_expense",
      status: missing.length ? "needs_clarification" : "needs_confirmation",
      confidence: amount && !expenseDate.needsClarification ? 0.85 : 0.65,
      data: { amount, notes: "", ...(expenseDate.date ? { expense_date: expenseDate.date } : {}) },
      missing
    };
  }

  if (hasAny(normalized, ["добавь напоминание", "создай напоминание", "напомни", "add reminder", "remind me"])) {
    return { intent: "add_reminder", status: "not_implemented", confidence: 0.7 };
  }

  return {
    intent: "unknown",
    status: "unrecognized",
    confidence: 0,
    locale: ["ru", "kk", "en"].includes(locale) ? locale : "ru"
  };
}
