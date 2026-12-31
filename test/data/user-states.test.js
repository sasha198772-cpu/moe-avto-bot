import test from "node:test";
import assert from "node:assert/strict";
import { clearUserState, getUserState, saveUserState, getActiveVehicleOrSupportWorkflowState } from "../../src/data/user-states.js";

test("getUserState selects only the requested Telegram user's state", async () => {
  const calls = [];
  const expected = { step: "expense_amount", data: '{"category":"fuel"}' };
  const db = {
    prepare(sql) {
      calls.push({ sql });
      return {
        bind(...values) {
          calls[0].values = values;
          return { async first() { calls[0].read = true; return expected; } };
        }
      };
    }
  };

  assert.equal(await getUserState(db, "telegram-123"), expected);
  assert.equal(calls[0].sql, "SELECT step, data FROM user_states WHERE telegram_id = ?");
  assert.deepEqual(calls[0].values, ["telegram-123"]);
  assert.equal(calls[0].read, true);
});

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

test("clearUserState deletes only the requested Telegram user's state", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      calls.push({ sql });
      return {
        bind(...values) {
          calls[0].values = values;
          return { async run() { calls[0].ran = true; } };
        }
      };
    }
  };

  await clearUserState(db, "telegram-456");

  assert.equal(calls[0].sql, "DELETE FROM user_states WHERE telegram_id = ?");
  assert.deepEqual(calls[0].values, ["telegram-456"]);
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

test("clearUserState propagates database errors", async () => {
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
    clearUserState(db, "telegram-123"),
    (error) => error === expected
  );
});


test("workflow state guard uses the same account and approved state list", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async first(){return {step:"support_user_reply"};}};}};}};
  assert.deepEqual(await getActiveVehicleOrSupportWorkflowState(db,"telegram-123"),{step:"support_user_reply"});
  assert.deepEqual(captured.values,["telegram-123"]);
  assert.match(captured.sql,/step IN \('brand', 'model', 'year', 'engine', 'engine_volume', 'mileage', 'vin', 'support_user_new', 'support_user_select', 'support_user_reply', 'support_admin_select', 'support_admin_reply'\)/);
});
