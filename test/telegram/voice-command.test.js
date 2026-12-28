import test from "node:test";
import assert from "node:assert/strict";
import { parseVoiceCommand } from "../../src/telegram/voice-command.js";

test("parses a complete fuel expense but does not execute it", () => {
  assert.deepEqual(parseVoiceCommand("Добавь расход 5000 бензин"), {
    intent: "add_expense",
    status: "needs_confirmation",
    confidence: 0.85,
    data: { amount: 5000, category: "fuel" },
    missing: []
  });
});

test("asks for missing expense amount and category", () => {
  const result = parseVoiceCommand("Добавь расход");
  assert.equal(result.intent, "add_expense");
  assert.equal(result.status, "needs_clarification");
  assert.deepEqual(result.missing, ["amount", "category"]);
});

test("parses mileage as a confirmation proposal", () => {
  const result = parseVoiceCommand("Пробег 319 740 километров");
  assert.equal(result.intent, "update_mileage");
  assert.equal(result.status, "needs_confirmation");
  assert.equal(result.data.mileage, 319740);
});

test("does not misread an incremental distance command as an absolute odometer value", () => {
  const result = parseVoiceCommand("Прибавь к пробегу ещё 500 км");
  assert.equal(result.intent, "increment_mileage");
  assert.equal(result.status, "unsupported_mileage_mode");
  assert.equal(result.data, undefined);
});

test("does not treat a spoken trip distance as a new odometer reading", () => {
  const result = parseVoiceCommand("Вчера проехал 300 км");
  assert.equal(result.intent, "increment_mileage");
  assert.equal(result.status, "unsupported_mileage_mode");
  assert.equal(parseVoiceCommand("Добавь 500 к пробегу").status, "unsupported_mileage_mode");
  assert.equal(parseVoiceCommand("Add 500 km to the odometer").status, "unsupported_mileage_mode");
});

test("guards incremental mileage phrasing in English and Kazakh too", () => {
  assert.equal(parseVoiceCommand("I drove 200 km").status, "unsupported_mileage_mode");
  assert.equal(parseVoiceCommand("Тағы 500 шақырым жүрдім").status, "unsupported_mileage_mode");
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

test("unknown speech remains unrecognized", () => {
  assert.equal(parseVoiceCommand("Привет как погода").status, "unrecognized");
});

test("parses Russian spoken amounts", () => {
  const result = parseVoiceCommand("Добавь расход пять тысяч бензин");
  assert.equal(result.intent, "add_expense");
  assert.equal(result.data.amount, 5000);
  assert.equal(result.data.category, "fuel");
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
    assert.equal(result.data.category, "fuel", phrase);
  }
});

test("does not mistake a numeric thousands phrase for its multiplier-free number", () => {
  assert.equal(parseVoiceCommand("Расход 15 тысяч бензин").data.amount, 15000);
  assert.equal(parseVoiceCommand("Expense 2 million fuel").data.amount, 2000000);
});

test("parses Kazakh spoken mileage", () => {
  const result = parseVoiceCommand("Жүріс үш жүз жиырма мың");
  assert.equal(result.intent, "update_mileage");
  assert.equal(result.data.mileage, 320000);
});

test("maintenance voice request is only a clarification proposal", () => {
  const result = parseVoiceCommand("Запиши замену масла");
  assert.equal(result.intent, "add_maintenance");
  assert.equal(result.status, "not_implemented");
  assert.equal(result.missing, undefined);
  assert.equal(result.data.service_name, "Запиши замену масла");
});

test("reminder voice request does not create a reminder without details", () => {
  const result = parseVoiceCommand("Напомни мне");
  assert.equal(result.intent, "add_reminder");
  assert.equal(result.status, "not_implemented");
});

test("document voice request does not create a document without details", () => {
  const result = parseVoiceCommand("Добавь документ");
  assert.equal(result.intent, "add_document");
  assert.equal(result.status, "not_implemented");
});

test("recognizes supported read-only reminder and document list intents", () => {
  assert.equal(parseVoiceCommand("Покажи напоминания").intent, "reminder_list");
  assert.equal(parseVoiceCommand("Покажи документы").intent, "document_list");
});
