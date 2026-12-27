import test from "node:test";
import assert from "node:assert/strict";
import { saveUserState } from "../../src/data/user-states.js";

test("saveUserState preserves SQL, parameter order, and JSON serialization", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      calls.push({ sql });
      return {
        bind(...values) {
          calls[0].values = values;
          return {
            async run() {
              calls[0].ran = true;
              return { success: true };
            }
          };
        }
      };
    }
  };

  await saveUserState(db, "telegram-123", "expense_amount", { category: "fuel", amount: 12500 });

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].sql,
    "INSERT INTO user_states (telegram_id, step, data) VALUES (?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET step = excluded.step, data = excluded.data"
  );
  assert.deepEqual(calls[0].values, [
    "telegram-123",
    "expense_amount",
    JSON.stringify({ category: "fuel", amount: 12500 })
  ]);
  assert.equal(calls[0].ran, true);
});

test("saveUserState propagates database errors", async () => {
  const expected = new Error("D1 unavailable");
  const db = {
    prepare() {
      return {
        bind() {
          return { async run() { throw expected; } };
        }
      };
    }
  };

  await assert.rejects(
    saveUserState(db, "telegram-123", "start", {}),
    (error) => error === expected
  );
});
