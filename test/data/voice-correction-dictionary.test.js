import test from "node:test";
import assert from "node:assert/strict";
import { detectSingleWordCorrection, saveVoiceCorrectionRule, listVoiceCorrectionRules, deleteVoiceCorrectionRule } from "../../src/data/voice-correction-dictionary.js";

function mockDb({ firstRows = [], allRows = [] } = {}) {
  const calls = [];
  return { calls, prepare(sql) { const call = { sql }; calls.push(call); return { bind(...values) { call.values = values; return {
    async first() { return firstRows.shift() || null; },
    async all() { return { results: allRows }; },
    async run() { return { meta: { changes: 1 } }; }
  }; } }; } };
}

test("detects exactly one changed word and rejects broader rewrites", () => {
  assert.deepEqual(detectSingleWordCorrection("Пробег 320000 бензин", "Пробег 320000 дизель"), { from_word: "бензин", to_word: "дизель" });
  assert.equal(detectSingleWordCorrection("добавь расход 5000", "создай расход 6000"), null);
  assert.equal(detectSingleWordCorrection("слово одно", "слово другое совсем"), null);
  assert.equal(detectSingleWordCorrection("пробег 320000", "пробег 321000"), null);
});

test("saves a rule only for the requested Telegram user", async () => {
  const db = mockDb({ firstRows: [null, { total: 0 }] });
  await saveVoiceCorrectionRule(db, "123", "Бензин", "Дизель");
  assert.deepEqual(db.calls.at(-1).values, ["123", "бензин", "Дизель"]);
  assert.match(db.calls.at(-1).sql, /INSERT INTO voice_correction_dictionary/);
});

test("lists only one user's rules and deletes only a rule owned by that user", async () => {
  const db = mockDb({ allRows: [{ id: 2, from_word: "бен", to_word: "бензин" }] });
  assert.equal((await listVoiceCorrectionRules(db, "123")).length, 1);
  assert.deepEqual(db.calls[0].values, ["123"]);
  await deleteVoiceCorrectionRule(db, "123", 2);
  assert.deepEqual(db.calls[1].values, ["123", 2]);
  assert.match(db.calls[1].sql, /telegram_id = \? AND id = \?/);
});

test("rejects invalid or multi-word correction rules", async () => {
  const db = mockDb();
  await assert.rejects(saveVoiceCorrectionRule(db, "123", "two words", "diesel"), /Invalid/);
});

test("rejects rules that could rewrite negation or command-control words", async () => {
  const db = mockDb();
  await assert.rejects(saveVoiceCorrectionRule(db, "123", "не", "да"), /Invalid/);
  await assert.rejects(saveVoiceCorrectionRule(db, "123", "gazo", "удали"), /Invalid/);
  assert.equal(detectSingleWordCorrection("не бензин", "да бензин"), null);
});


test("normalizes Cyrillic correction keys before querying and storing", async () => {
  const db = mockDb({ firstRows: [null, { total: 0 }] });
  await saveVoiceCorrectionRule(db, "123", "БЕНЗИН", "Дизель");
  assert.deepEqual(db.calls[0].values, ["123", "бензин"]);
  assert.deepEqual(db.calls.at(-1).values, ["123", "бензин", "Дизель"]);
  assert.match(db.calls[0].sql, /from_word = \?/);
});
