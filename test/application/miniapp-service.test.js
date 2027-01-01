import test from "node:test";
import assert from "node:assert/strict";
import {
  createMiniAppExpense,
  updateMiniAppExpense,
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

test("Mini App partial expense updates preserve fields omitted by the client", async () => {
  let updateValues;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          if (sql.includes("FROM vehicles WHERE id = ?")) {
            return { async first() { return { brand: "Mitsubishi", model: "Pajero" }; } };
          }
          if (sql.includes("FROM expenses WHERE id = ?")) {
            return { async first() { return { id: 5, category: "Fuel", expense_date: "27.12.2026", amount: 1000, notes: "full tank" }; } };
          }
          if (sql.startsWith("UPDATE expenses")) {
            updateValues = values;
            return { async run() { return { success: true }; } };
          }
          throw new Error("Unexpected SQL: " + sql);
        }
      };
    }
  };

  await updateMiniAppExpense(db, "owner-A", 77, 5, { amount: "2500" });
  assert.deepEqual(updateValues, ["Fuel", "27.12.2026", 2500, "full tank", 5, "owner-A", 77]);
});


test("Mini App bootstrap includes the existing unique Telegram account count", async () => {
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async all() { return { results: [] }; },
            async first() {
              if (sql.includes("COUNT(DISTINCT telegram_id)")) return { total: 17 };
              if (sql.includes("SELECT language")) return null;
              if (sql.includes("JOIN vehicles")) return { id: 4, brand: "Mitsubishi", model: "Pajero" };
              if (sql.includes("COUNT(*)")) return { total: 0 };
              return null;
            },
            async run() { return { success: true }; }
          };
        },
        async first() {
          if (sql.includes("COUNT(DISTINCT telegram_id)")) return { total: 17 };
          return null;
        }
      };
    }
  };
  const { getMiniAppBootstrap } = await import("../../src/application/miniapp-service.js");
  const result = await getMiniAppBootstrap(db, "telegram-user");
  assert.equal(result.communityCount, 17);
  assert.equal(result.vehicles.length, 0);
});
