import test from "node:test";
import assert from "node:assert/strict";
import {
  createMiniAppExpense,
  switchMiniAppVehicle,
  updateMiniAppLanguage,
  MiniAppNotFoundError
} from "../../src/application/miniapp-service.js";

test("Mini App expense creation refuses a vehicle owned by another account", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          calls.push({ sql, values });
          return {
            async first() { return null; },
            async run() { throw new Error("A write must not happen"); }
          };
        }
      };
    }
  };

  await assert.rejects(
    createMiniAppExpense(db, "owner-A", 77, {
      category: "Fuel",
      expense_date: "27.12.2026",
      amount: 1000,
      notes: ""
    }),
    MiniAppNotFoundError
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].values, [77, "owner-A"]);
  assert.match(calls[0].sql, /telegram_id = \?/);
});

test("Mini App vehicle switching cannot select another user's vehicle", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          calls.push({ sql, values });
          return {
            async first() { return null; },
            async run() { throw new Error("A write must not happen"); }
          };
        }
      };
    }
  };

  await assert.rejects(switchMiniAppVehicle(db, "owner-A", 88), MiniAppNotFoundError);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].values, [88, "owner-A"]);
});

test("Mini App language changes accept only supported locales", async () => {
  let calls = 0;
  const db = { prepare() { calls += 1; throw new Error("Unexpected database access"); } };
  await assert.rejects(updateMiniAppLanguage(db, "owner-A", "xx"), RangeError);
  assert.equal(calls, 0);
});
