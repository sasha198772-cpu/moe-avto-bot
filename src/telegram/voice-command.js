import { parseMileage } from "../domain/parse-mileage.js";

const CATEGORY_ALIASES = [
  { category: "fuel", words: ["топливо", "бензин", "дизель", "заправ", "жанармай", "fuel", "petrol", "diesel"] },
  { category: "repair", words: ["ремонт", "жөндеу", "repair", "механик"] },
  { category: "parts", words: ["запчаст", "детал", "бөлшек", "parts", "spare part"] },
  { category: "other", words: ["другое", "прочее", "басқа", "other"] }
];

const hasAny = (value, words) => words.some((word) => value.includes(word));

function normalizeTranscript(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[ё]/g, "е")
    .replace(/[.,!?;:()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findAmount(value) {
  const matches = value.match(/(?:^|\s)(\d{1,3}(?:[\s.]\d{3})+|\d+)(?:\s|$)/g) || [];
  for (const match of matches) {
    const amount = Number(match.replace(/[^\d]/g, ""));
    if (Number.isSafeInteger(amount) && amount > 0) return amount;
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
export function parseVoiceCommand(transcript, locale = "ru") {
  const normalized = normalizeTranscript(transcript);
  if (!normalized) return { intent: "unknown", status: "unrecognized", confidence: 0 };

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
  if (hasAny(normalized, ["список документов", "покажи документы", "документы", "document list", "show documents"])) {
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
  if (hasAny(normalized, ["сменить язык", "изменить язык", "change language", "тілді өзгерту"])) {
    return { intent: "change_language", status: "ready", confidence: 0.9 };
  }

  if (hasAny(normalized, ["пробег", "одометр", "километраж", "жүріс", "mileage", "odometer"])) {
    const numberMatch = normalized.match(/(?:^|\s)(\d{1,3}(?:[\s.]\d{3})+|\d+)(?:\s|$)/);
    const mileage = numberMatch ? parseMileage(numberMatch[1]) : NaN;
    return Number.isSafeInteger(mileage) && mileage >= 0
      ? { intent: "update_mileage", status: "needs_confirmation", confidence: 0.85, data: { mileage } }
      : { intent: "update_mileage", status: "needs_clarification", confidence: 0.65, missing: ["mileage"] };
  }

  if (hasAny(normalized, ["расход", "потратил", "оплатил", "заправ", "шығын", "spent", "expense", "fuel"])) {
    const amount = findAmount(normalized);
    const category = findCategory(normalized);
    const missing = [];
    if (!amount) missing.push("amount");
    if (!category) missing.push("category");
    return {
      intent: "add_expense",
      status: missing.length ? "needs_clarification" : "needs_confirmation",
      confidence: amount && category ? 0.85 : 0.65,
      data: { amount, category },
      missing
    };
  }

  if (hasAny(normalized, ["обслуживание", "ремонт", "замена масла", "заменил масло", "техобслуживание", "maintenance", "service"])) {
    const serviceName = String(transcript).trim();
    return {
      intent: "add_maintenance",
      status: "needs_clarification",
      confidence: 0.7,
      data: { service_name: serviceName },
      missing: ["service_date", "mileage", "cost"]
    };
  }

  if (hasAny(normalized, ["добавь напоминание", "создай напоминание", "напомни", "add reminder", "remind me"])) {
    return { intent: "add_reminder", status: "needs_clarification", confidence: 0.7, missing: ["title", "date"] };
  }

  if (hasAny(normalized, ["добавь документ", "добавить документ", "add document"])) {
    return { intent: "add_document", status: "needs_clarification", confidence: 0.7, missing: ["document_type", "expiry_date"] };
  }

  return {
    intent: "unknown",
    status: "unrecognized",
    confidence: 0,
    locale: ["ru", "kk", "en"].includes(locale) ? locale : "ru"
  };
}
