import test from "node:test";
import assert from "node:assert/strict";
import { parseVoiceCommand } from "../../src/telegram/voice-command.js";

test("parses an expense without guessing its category", () => {
  assert.deepEqual(parseVoiceCommand("Добавь расход 5000 бензин"), {
    intent: "add_expense",
    status: "needs_confirmation",
    confidence: 0.85,
    data: { amount: 5000, notes: "" },
    missing: []
  });
});

test("asks only for a missing expense amount; category is selected by the owner later", () => {
  const result = parseVoiceCommand("Добавь расход");
  assert.equal(result.intent, "add_expense");
  assert.equal(result.status, "needs_clarification");
  assert.deepEqual(result.missing, ["amount"]);
});

test("parses mileage as a confirmation proposal", () => {
  const result = parseVoiceCommand("Пробег 319 740 километров");
  assert.equal(result.intent, "update_mileage");
  assert.equal(result.status, "needs_confirmation");
  assert.equal(result.data.mileage, 319740);
});

test("parses mileage updates with varied wording in Russian, Kazakh, and English", () => {
  const cases = [
    ["Измени пробег 320-046", 320046],
    ["Замени пробег на 320 046", 320046],
    ["Обнови пробег до 320.046", 320046],
    ["Обнови пробег 320.0.44", 320044],
    ["Обнови пробег 320 0 44", 320044],
    ["Update mileage 320.0.44", 320044],
    ["Исправь показания одометра 320046", 320046],
    ["Переделай километраж 320-046", 320046],
    ["Жүрісті өзгерт 320-046", 320046],
    ["Жүрісті жаңарт 320 046", 320046],
    ["Одометр көрсеткішін өзгерт 320.046", 320046],
    ["Change mileage to 320-046", 320046],
    ["Update odometer 320 046", 320046],
    ["Correct the mileage to 320.046", 320046],
    ["Replace mileage with 320046", 320046]
  ];

  for (const [command, expectedMileage] of cases) {
    const result = parseVoiceCommand(command);
    assert.equal(result.intent, "update_mileage", command);
    assert.equal(result.status, "needs_confirmation", command);
    assert.equal(result.data.mileage, expectedMileage, command);
  }
});

test("does not misread an incremental distance command as an absolute odometer value", () => {
  const result = parseVoiceCommand("Прибавь к пробегу ещё 500 км");
  assert.equal(result.intent, "increment_mileage");
  assert.equal(result.status, "needs_confirmation");
  assert.equal(result.data.distance_km, 500);
});

test("does not treat a spoken trip distance as a new odometer reading", () => {
  const result = parseVoiceCommand("Вчера проехал 300 км");
  assert.equal(result.intent, "increment_mileage");
  assert.equal(result.status, "needs_confirmation");
  assert.equal(result.data.distance_km, 300);
  assert.equal(parseVoiceCommand("Добавь 500 к пробегу").data.distance_km, 500);
  assert.equal(parseVoiceCommand("Add 500 km to the odometer").data.distance_km, 500);
  assert.equal(parseVoiceCommand("Пробег плюс 350 километров").data.distance_km, 350);
});

test("guards incremental mileage phrasing in English and Kazakh too", () => {
  assert.equal(parseVoiceCommand("I drove 200 km").data.distance_km, 200);
  assert.equal(parseVoiceCommand("Тағы 500 шақырым жүрдім").data.distance_km, 500);
});

test("does not accept voice vehicle registration", () => {
  assert.equal(parseVoiceCommand("Добавь автомобиль Mitsubishi Pajero").status, "unsupported_voice");
});

test("routes destructive requests to the manual flow", () => {
  assert.equal(parseVoiceCommand("Удали все данные").status, "requires_manual_flow");
});

test("recognizes read-only document and expense queries", () => {
  assert.equal(parseVoiceCommand("Покажи документы").intent, "document_list");
  assert.equal(parseVoiceCommand("Итоги расходов").intent, "expense_totals");
});

test("recognizes flexible multilingual document expiry requests", () => {
  const cases = [
    ["Когда заканчивается страховка?", "ru", "insurance"],
    ["До какого числа действует ОСАГО?", "ru", "insurance"],
    ["Покажи срок моего страхового полиса", "ru", "insurance"],
    ["Проверь, когда истекает страховка", "ru", "insurance"],
    ["Қай кезде сақтандыру мерзімі бітеді?", "kk", "insurance"],
    ["Сақтандыру қашан аяқталады?", "kk", "insurance"],
    ["When does my insurance expire?", "en", "insurance"],
    ["Show me the insurance expiry date", "en", "insurance"],
    ["Когда заканчивается техосмотр?", "ru", "inspection"],
    ["До какого числа действует техосмотр?", "ru", "inspection"],
    ["Покажи срок технического осмотра", "ru", "inspection"],
    ["Техникалық байқау қашан аяқталады?", "kk", "inspection"],
    ["Қай күнге дейін техосмотр жарамды?", "kk", "inspection"],
    ["When does my vehicle inspection expire?", "en", "inspection"],
    ["How long is the inspection valid?", "en", "inspection"],
    ["Когда заканчиваются водительские права?", "ru", "license"],
    ["Когда кончатся права?", "ru", "license"],
    ["Когда кончится водительское удостоверение?", "ru", "license"],
    ["Когда кончатся водительские права?", "ru", "license"],
    ["Какой срок годности у прав?", "ru", "license"],
    ["Срок годности водительского удостоверения", "ru", "license"],
    ["Сколько осталось до окончания водительского удостоверения?", "ru", "license"],
    ["До какого числа действуют права?", "ru", "license"],
    ["Когда истечёт удостоверение водителя?", "ru", "license"],
    ["Жүргізуші куәлігінің мерзімі қашан бітеді?", "kk", "license"],
    ["Куәліктің жарамдылық мерзімі қашан аяқталады?", "kk", "license"],
    ["When does my driver's license expire?", "en", "license"],
    ["What's the expiration date of my driving licence?", "en", "license"]
  ];

  for (const [phrase, locale, documentType] of cases) {
    const result = parseVoiceCommand(phrase, locale);
    assert.equal(result.intent, "document_expiry", phrase);
    assert.equal(result.status, "ready", phrase);
    assert.equal(result.data.document_type, documentType, phrase);
  }
});

test("parses insurance and inspection additions with spoken month names and ISO dates", () => {
  const cases = [
    ["Добавь в документы страховку, которая кончится 27 апреля 2027 года.", "ru", "insurance", "2027-04-27"],
    ["Добавь тихосмотр, который кончится 5 апреля 2027 года.", "ru", "inspection", "2027-04-05"],
    ["Добавь водительские права, которые кончатся 26 мая 2027 года", "ru", "license", "2027-05-26"],
    ["Добавь водительское удостоверение до 26.05.2027", "ru", "license", "2027-05-26"],
    ["Жүргізуші куәлігін 26 мамыр 2027 дейін қос", "kk", "license", "2027-05-26"],
    ["Add driver's license ending 26 May 2027", "en", "license", "2027-05-26"],
    ["Добавь техосмотр до 05.04.2027", "ru", "inspection", "2027-04-05"],
    ["Сақтандыруды 23 сәуір 2027 дейін қос", "kk", "insurance", "2027-04-23"],
    ["Add insurance ending 23 April 2027", "en", "insurance", "2027-04-23"],
    ["Add inspection until 5 May 2027", "en", "inspection", "2027-05-05"]
  ];
  for (const [phrase, locale, type, date] of cases) {
    const result = parseVoiceCommand(phrase, locale);
    assert.equal(result.intent, "add_document", phrase);
    assert.equal(result.status, "ready", phrase);
    assert.equal(result.data.document_type, type, phrase);
    assert.equal(result.data.expiry_date, date, phrase);
  }
});

test("does not parse an impossible spoken document expiry date", () => {
  const result = parseVoiceCommand("Добавь страховку до 31 февраля 2027 года", "ru");
  assert.equal(result.intent, "add_document");
  assert.equal(result.data, undefined);
});

test("recognizes add-document commands in Russian, Kazakh and English", () => {
  for (const [phrase, locale] of [
    ["Добавь документ", "ru"],
    ["Сохрани документ автомобиля", "ru"],
    ["Құжат қос", "kk"],
    ["Құжатты сақта", "kk"],
    ["Add a document", "en"],
    ["Save vehicle document", "en"]
  ]) {
    const result = parseVoiceCommand(phrase, locale);
    assert.equal(result.intent, "add_document", phrase);
    assert.equal(result.status, "ready", phrase);
  }
});

test("recognizes natural document-list requests in all supported languages", () => {
  for (const [phrase, locale] of [
    ["Покажи мне все документы машины", "ru"],
    ["Какие документы сохранены?", "ru"],
    ["Құжаттарымды көрсет", "kk"],
    ["Барлық құжаттарды көрсет", "kk"],
    ["Show all my vehicle documents", "en"]
  ]) {
    assert.equal(parseVoiceCommand(phrase, locale).intent, "document_list", phrase);
  }
});

test("unknown speech remains unrecognized", () => {
  assert.equal(parseVoiceCommand("Привет как погода").status, "unrecognized");
});


test("routes free-form repair costs to owner category selection, not maintenance logging", () => {
  const result = parseVoiceCommand("Сегодня ремонт вылез в 30 тысяч тенге", "ru", "2026-12-30");
  assert.equal(result.intent, "add_expense");
  assert.equal(result.status, "needs_confirmation");
  assert.equal(result.data.amount, 30000);
  assert.equal(result.data.category, undefined);
});

test("keeps existing oil-change maintenance commands separate from ordinary expenses", () => {
  const noCost = parseVoiceCommand("Сегодня заменил масло с интервалом на 8000 км", "ru", "2026-12-30");
  assert.equal(noCost.intent, "add_maintenance");
  assert.equal(noCost.data.interval_km, 8000);
  assert.equal(noCost.data.cost, undefined);

  const withCost = parseVoiceCommand("Сегодня заменил масло за 25000 тенге, следующая замена через 8000 км", "ru", "2026-12-30");
  assert.equal(withCost.intent, "add_maintenance");
  assert.equal(withCost.data.cost, 25000);
  assert.equal(withCost.data.interval_km, 8000);

  const paidForOil = parseVoiceCommand("Сегодня потратил 25000 тенге на замену масла", "ru", "2026-12-30");
  assert.equal(paidForOil.intent, "add_maintenance");

  for (const phrase of [
    "Сегодня поменял масло, интервал 8 тысяч километров",
    "Сегодня поменял масло, интервал восемь тысяч километров",
    "Сегодня заменил масло каждые 8 тыс км"
  ]) {
    const result = parseVoiceCommand(phrase, "ru", "2026-12-30");
    assert.equal(result.intent, "add_maintenance", phrase);
    assert.equal(result.data.interval_km, 8000, phrase);
  }
});

test("does not silently treat foreign-currency amounts as tenge", () => {
  const result = parseVoiceCommand("Paid 50 dollars for fuel", "en", "2026-12-30");
  assert.equal(result.intent, "add_expense");
  assert.equal(result.data.amount, null);
  assert.ok(result.missing.includes("amount"));
});

test("does not read colloquial money units as literal numeric amounts", () => {
  const result = parseVoiceCommand("Вбухал 50 косарей на ходовку", "ru", "2026-12-30");
  assert.equal(result.intent, "add_expense");
  assert.equal(result.data.amount, null);
  assert.ok(result.missing.includes("amount"));

  const withoutVerb = parseVoiceCommand("Сотка на ходовку", "ru", "2026-12-30");
  assert.equal(withoutVerb.intent, "add_expense");
  assert.equal(withoutVerb.data.amount, null);
  assert.ok(withoutVerb.missing.includes("amount"));
});

test("parses Russian spoken amounts", () => {
  const result = parseVoiceCommand("Добавь расход пять тысяч бензин");
  assert.equal(result.intent, "add_expense");
  assert.equal(result.data.amount, 5000);
  assert.equal(result.data.category, undefined);
  assert.equal(result.status, "needs_confirmation");
});

test("parses numeric shorthand for thousands in Russian, Kazakh and English", () => {
  for (const phrase of [
    "Расход 15к на бензин",
    "Потратил 15 тысяч на бензин",
    "Расход 15 тыс бензин",
    "Жанармайға 15 мың төледім",
    "Paid 15k for gas",
    "Spent 15 thousand on gasoline"
  ]) {
    const result = parseVoiceCommand(phrase);
    assert.equal(result.intent, "add_expense", phrase);
    assert.equal(result.status, "needs_confirmation", phrase);
    assert.equal(result.data.amount, 15000, phrase);
    assert.equal(result.data.category, undefined, phrase);
  }
});

test("does not mistake a numeric thousands phrase for its multiplier-free number", () => {
  assert.equal(parseVoiceCommand("Расход 15 тысяч бензин").data.amount, 15000);
  assert.equal(parseVoiceCommand("Expense 2 million fuel").data.amount, 2000000);
});

test("does not mistake fuel volume for the expense amount", () => {
  assert.equal(parseVoiceCommand("Заправил 40 литров на 5000 бензин").data.amount, 5000);
  assert.equal(parseVoiceCommand("Spent 35 liters for 6000 fuel").data.amount, 6000);
});

test("parses yesterday, day-before-yesterday and explicit expense dates", () => {
  const yesterday = parseVoiceCommand("Вчера потратил 15 тысяч на бензин", "ru", "2026-12-28");
  assert.equal(yesterday.status, "needs_confirmation");
  assert.equal(yesterday.data.amount, 15000);
  assert.equal(yesterday.data.expense_date, "27.12.2026");

  const dayBefore = parseVoiceCommand("Позавчера оплатил 5000 бензин", "ru", "2026-12-28");
  assert.equal(dayBefore.data.expense_date, "26.12.2026");

  const explicit = parseVoiceCommand("Потратил 15000 бензин 25.12.2026", "ru", "2026-12-28");
  assert.equal(explicit.status, "needs_confirmation");
  assert.equal(explicit.data.amount, 15000);
  assert.equal(explicit.data.expense_date, "25.12.2026");
});

test("asks for clarification instead of guessing vague expense dates", () => {
  const result = parseVoiceCommand("На прошлой неделе потратил 5000 бензин", "ru", "2026-12-28");
  assert.equal(result.status, "needs_clarification");
  assert.ok(result.missing.includes("date"));
  assert.equal(result.data.expense_date, undefined);
});

test("does not mistake an explicit date for the expense amount", () => {
  const result = parseVoiceCommand("Расход 25.12.2026 15000 бензин", "ru", "2026-12-28");
  assert.equal(result.data.amount, 15000);
  assert.equal(result.data.expense_date, "25.12.2026");
});

test("parses Kazakh spoken mileage", () => {
  const result = parseVoiceCommand("Жүріс үш жүз жиырма мың");
  assert.equal(result.intent, "update_mileage");
  assert.equal(result.data.mileage, 320000);
});

test("maintenance voice request proposes a record without inventing a cost", () => {
  const result = parseVoiceCommand("Запиши замену масла", "ru", "2026-12-29");
  assert.equal(result.intent, "add_maintenance");
  assert.equal(result.status, "needs_confirmation");
  assert.equal(result.data.service_name, "Замена масла");
  assert.equal(result.data.service_date, "29.12.2026");
  assert.equal(result.data.cost, undefined);
});

test("oil maintenance voice request parses optional cost and next interval", () => {
  const result = parseVoiceCommand("Сегодня заменил масло. Через 8000 километров заменить. Цена восемь тысяч тенге", "ru", "2026-12-29");
  assert.equal(result.intent, "add_maintenance");
  assert.equal(result.status, "needs_confirmation");
  assert.equal(result.data.service_name, "Замена масла");
  assert.equal(result.data.service_date, "29.12.2026");
  assert.equal(result.data.interval_km, 8000);
  assert.equal(result.data.cost, 8000);
});

test("reminder voice request does not create a reminder without details", () => {
  const result = parseVoiceCommand("Напомни мне");
  assert.equal(result.intent, "add_reminder");
  assert.equal(result.status, "not_implemented");
});

test("document voice request starts the existing document creation flow", () => {
  const result = parseVoiceCommand("Добавь документ");
  assert.equal(result.intent, "add_document");
  assert.equal(result.status, "ready");
});

test("recognizes explicit target language changes without a confirmation step", () => {
  assert.deepEqual(parseVoiceCommand("Переключи язык на казахский"), {
    intent: "set_language", status: "ready", confidence: 0.95, data: { language: "kk" }
  });
  assert.equal(parseVoiceCommand("Switch language to English").data.language, "en");
  assert.equal(parseVoiceCommand("Сменить язык на русский").data.language, "ru");
  assert.equal(parseVoiceCommand("Сменить язык").intent, "change_language");
});

test("recognizes supported read-only reminder and document list intents", () => {
  assert.equal(parseVoiceCommand("Покажи напоминания").intent, "reminder_list");
  assert.equal(parseVoiceCommand("Покажи документы").intent, "document_list");
});


test("voice parser applies confirmed correction rules before intent parsing", () => {
  const result = parseVoiceCommand("Добавь расход 5000 gazo", "ru", null, [{ from_word: "gazo", to_word: "бензин" }]);
  assert.equal(result.intent, "add_expense");
  assert.equal(result.data.amount, 5000);
  assert.equal(result.data.category, undefined);
});

test("recognizes explicit voice correction dictionary management commands", () => {
  assert.equal(parseVoiceCommand("Покажи словарь исправлений").intent, "list_voice_corrections");
  assert.deepEqual(parseVoiceCommand("Запомни исправление бен на бензин").data, { from_word: "бен", to_word: "бензин" });
  assert.deepEqual(parseVoiceCommand("Удали правило 4").data, { id: 4 });
});


test("recognizes read-only oil-change status questions without creating maintenance records", () => {
  const cases = [
    ["Сколько осталось до конца замены масла?", "ru"],
    ["Сколько осталось до замены масла?", "ru"],
    ["Когда менять масло?", "ru"],
    ["Когда замена масла?", "ru"],
    ["Замена масла когда?", "ru"],
    ["Когда будет замена масла?", "ru"],
    ["Когда пора менять масло?", "ru"],
    ["Через сколько менять масло?", "ru"],
    ["Масло когда менять?", "ru"],
    ["Май ауыстыруға дейін қанша км қалды?", "kk"],
    ["Май қашан ауыстыру керек?", "kk"],
    ["Май қашан ауыстырылады?", "kk"],
    ["Келесі май ауыстыру қашан?", "kk"],
    ["Май ауыстыратын уақыт қашан?", "kk"],
    ["How many km until the next oil change?", "en"],
    ["When should I change the oil?", "en"],
    ["When is my oil change?", "en"],
    ["When's the next oil change?", "en"],
    ["When s the next oil change?", "en"],
    ["When’s the next oil change?", "en"],
    ["When do I need to change the oil?", "en"],
    ["When is it time for an oil change?", "en"]
  ];
  for (const [phrase, locale] of cases) {
    const result = parseVoiceCommand(phrase, locale, "2026-12-29");
    assert.equal(result.intent, "oil_change_status", phrase);
    assert.equal(result.status, "ready", phrase);
    assert.equal(result.data, undefined, phrase);
  }
});

test("parses maintenance costs across languages and free-form wording", () => {
  const cases = [
    ["Сегодня я заменил масло за восемь тысяч тенге", "ru"],
    ["Сегодня заменил масло за 8000 тенге", "ru"],
    ["Сегодня заменил масло восемь тысяч тенге", "ru"],
    ["Замену масла оплатил 8 тыс. тг", "ru"],
    ["Масло поменял, обошлось в 8 000 ₸", "ru"],
    ["Май ауыстырдым, сегіз мың теңге төледім", "kk"],
    ["Май ауыстыру құны сегіз мың теңге", "kk"],
    ["Май ауыстырдым 8000 теңге", "kk"],
    ["I paid eight thousand tenge for an oil change", "en"],
    ["Oil change cost 8,000 KZT", "en"],
    ["Changed the oil for 8000 tenge", "en"]
  ];

  for (const [phrase, locale] of cases) {
    const result = parseVoiceCommand(phrase, locale, "2026-12-29");
    assert.equal(result.intent, "add_maintenance", phrase);
    assert.equal(result.status, "needs_confirmation", phrase);
    assert.equal(result.data.cost, 8000, phrase);
    assert.equal(result.data.service_name, "Замена масла", phrase);
  }
});

test("does not invent a maintenance cost when no currency or price is stated", () => {
  const result = parseVoiceCommand("Сегодня заменил масло", "ru", "2026-12-29");
  assert.equal(result.intent, "add_maintenance");
  assert.equal(result.data.cost, undefined);
});


test("asks which document is meant when an expiry request has no subject", () => {
  for (const [phrase, locale] of [
    ["Когда заканчиваются?", "ru"],
    ["Срок годности", "ru"],
    ["Когда истекает?", "ru"],
    ["Мерзімі қашан аяқталады?", "kk"],
    ["Жарамдылық мерзімі", "kk"],
    ["When does it expire?", "en"],
    ["Expiry date", "en"]
  ]) {
    const result = parseVoiceCommand(phrase, locale);
    assert.equal(result.intent, "document_expiry", phrase);
    assert.equal(result.status, "needs_clarification", phrase);
    assert.deepEqual(result.missing, ["document_type"], phrase);
  }
});
