import test from "node:test";
import assert from "node:assert/strict";
import { runScheduled } from "../../src/application/run-scheduled.js";

test("scheduled workflow exits when required runtime bindings are absent", async () => {
  const originalError = console.error;
  const errors = [];
  console.error = (...args) => errors.push(args);
  try {
    assert.equal(await runScheduled({}, {}), undefined);
    assert.equal(errors.length, 1);
  } finally {
    console.error = originalError;
  }
});

test("scheduled workflow keeps cleanup and owner-linked notification queries", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return {
        bind(...values) {
          call.values = values;
          return {
            async all() { return { results: [] }; },
            async first() { return null; },
            async run() { return { success: true }; }
          };
        },
        async run() { return { success: true }; }
      };
    }
  };
  await runScheduled({}, { DB: db }, {
    sendMessage: async () => new Response(JSON.stringify({ ok: true }), { status: 200 })
  });

  assert.match(calls[0].sql, /DELETE FROM processed_updates WHERE processed_at < datetime\('now', '-30 days'\)/);
  const selects = calls.filter(call => call.sql.startsWith("SELECT"));
  assert.equal(selects.length, 5);
  assert.equal(selects[0].values.length, 1);
  assert.match(selects[0].sql, /JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id/);
  assert.match(selects[1].sql, /d.notified_before = 0/);
  assert.match(selects[2].sql, /d.notified_on_day = 0/);
  assert.match(selects[3].sql, /JOIN vehicles v ON v.id = r.vehicle_id AND v.telegram_id = r.telegram_id/);
  assert.match(selects[4].sql, /r.notified_on_day = 0/);
});
