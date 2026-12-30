import test from "node:test";
import assert from "node:assert/strict";
import { enrichVoiceExpenseIntent } from "../../src/telegram/voice-expense-intent.js";

function fakeAi(payload) {
  return {
    async run(model, options) {
      assert.equal(model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
      assert.equal(options.temperature, 0);
      return { response: JSON.stringify(payload) };
    }
  };
}

test("extracts colloquial tenge amounts and keeps the expense detail as a comment", async () => {
  const parsed = {
    intent: "add_expense",
    status: "needs_clarification",
    confidence: 0.65,
    data: { amount: null, notes: "" },
    missing: ["amount"]
  };
  const result = await enrichVoiceExpenseIntent({
    ai: fakeAi({ intent: "add_expense", amount_tenge: 50000, description: "Ходовка", confidence: 0.96 }),
    transcript: "Сегодня вбухал 50 косарей на ходовку",
    parsed,
    todayIso: "2026-12-30"
  });
  assert.equal(result.intent, "add_expense");
  assert.equal(result.status, "needs_confirmation");
  assert.equal(result.data.amount, 50000);
  assert.equal(result.data.notes, "Ходовка");
  assert.equal(result.data.category, undefined);
});

test("understands a colloquial amount without a numeric token", async () => {
  const parsed = {
    intent: "add_expense",
    status: "needs_clarification",
    confidence: 0.65,
    data: { amount: null, notes: "" },
    missing: ["amount"]
  };
  const result = await enrichVoiceExpenseIntent({
    ai: fakeAi({ intent: "add_expense", amount_tenge: 100000, description: "За ремонт", confidence: 0.91 }),
    transcript: "Отдал сотку за ремонт",
    parsed,
    todayIso: "2026-12-30"
  });
  assert.equal(result.data.amount, 100000);
  assert.equal(result.data.notes, "За ремонт");
  assert.equal(result.status, "needs_confirmation");
});

test("understands a larger colloquial amount such as a three-hundred-thousand shorthand", async () => {
  const parsed = {
    intent: "add_expense",
    status: "needs_clarification",
    confidence: 0.65,
    data: { amount: null, notes: "" },
    missing: ["amount"]
  };
  const result = await enrichVoiceExpenseIntent({
    ai: fakeAi({ intent: "add_expense", amount_tenge: 300000, description: "В ходовку", confidence: 0.9 }),
    transcript: "Вложил трёхсотку в ходовку",
    parsed,
    todayIso: "2026-12-30"
  });
  assert.equal(result.data.amount, 300000);
  assert.equal(result.data.notes, "В ходовку");
  assert.equal(result.status, "needs_confirmation");
});

test("supports mixed Kazakh and Russian phrasing", async () => {
  const parsed = {
    intent: "add_expense",
    status: "needs_confirmation",
    confidence: 0.85,
    data: { amount: 50000, notes: "" },
    missing: []
  };
  const result = await enrichVoiceExpenseIntent({
    ai: fakeAi({ intent: "add_expense", amount_tenge: 50000, description: "ходовка", confidence: 0.94 }),
    transcript: "Бүгін вбухал 50 тысяч на ходовку",
    parsed,
    todayIso: "2026-12-30"
  });
  assert.equal(result.data.amount, 50000);
  assert.equal(result.data.notes, "ходовка");
});

test("allows a clear amount even when the user does not say what it was spent on", async () => {
  const parsed = {
    intent: "add_expense",
    status: "needs_confirmation",
    confidence: 0.85,
    data: { amount: 50000, notes: "" },
    missing: []
  };
  const result = await enrichVoiceExpenseIntent({
    ai: fakeAi({ intent: "add_expense", amount_tenge: 50000, description: "", confidence: 0.93 }),
    transcript: "Сегодня потратил 50 000 тенге",
    parsed,
    todayIso: "2026-12-30"
  });
  assert.equal(result.data.amount, 50000);
  assert.equal(result.data.notes, "");
  assert.equal(result.status, "needs_confirmation");
});

test("does not guess an ambiguous amount", async () => {
  const parsed = {
    intent: "add_expense",
    status: "needs_clarification",
    confidence: 0.65,
    data: { amount: null, notes: "" },
    missing: ["amount"]
  };
  const result = await enrichVoiceExpenseIntent({
    ai: fakeAi({ intent: "add_expense", amount_tenge: null, description: "Ремонт", confidence: 0.88 }),
    transcript: "Потратил какую-то сумму на ремонт",
    parsed,
    todayIso: "2026-12-30"
  });
  assert.equal(result.status, "needs_clarification");
  assert.equal(result.data.amount, null);
  assert.ok(result.missing.includes("amount"));
});

test("does not reinterpret maintenance operations as ordinary expenses", async () => {
  let calls = 0;
  const result = await enrichVoiceExpenseIntent({
    ai: { async run() { calls += 1; } },
    transcript: "Сегодня заменил масло, следующая замена через 8000 км",
    parsed: { intent: "add_maintenance", status: "needs_confirmation", data: { interval_km: 8000 } },
    todayIso: "2026-12-30"
  });
  assert.equal(calls, 0);
  assert.equal(result.intent, "add_maintenance");
});

test("keeps the original phrase as a comment if Workers AI is unavailable", async () => {
  const parsed = {
    intent: "add_expense",
    status: "needs_confirmation",
    confidence: 0.85,
    data: { amount: 30000, notes: "" },
    missing: []
  };
  const result = await enrichVoiceExpenseIntent({
    ai: null,
    transcript: "Сегодня ремонт вылез в 30 тысяч",
    parsed,
    todayIso: "2026-12-30"
  });
  assert.equal(result.data.amount, 30000);
  assert.equal(result.data.notes, "Сегодня ремонт вылез в 30 тысяч");
});
