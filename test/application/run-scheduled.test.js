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
  assert.ok(calls.some(call => call.sql.includes("DELETE FROM voice_transcript_reviews WHERE created_at < datetime('now', '-10 minutes')")));
  assert.ok(calls.some(call => call.sql.includes("DELETE FROM voice_operation_receipts WHERE created_at < datetime('now', '-30 days')")));
  const selects = calls.filter(call => call.sql.startsWith("SELECT"));
  assert.equal(selects.length, 6);
  assert.equal(selects[0].values.length, 1);
  assert.match(selects[0].sql, /JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id/);
  assert.match(selects[1].sql, /d.notified_before = 0/);
  assert.match(selects[2].sql, /d.notified_on_day = 0/);
  assert.match(selects[3].sql, /JOIN vehicles v ON v.id = r.vehicle_id AND v.telegram_id = r.telegram_id/);
  assert.match(selects[4].sql, /r.notified_on_day = 0/);
  assert.match(selects[5].sql, /FROM oil_change_settings o/);
});

function createScheduledDb({ reminderRows = [] } = {}) {
  const updates = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() {
              if (sql.includes("FROM reminders r") && sql.includes("r.notified_before = 0")) {
                return { results: reminderRows };
              }
              return { results: [] };
            },
            async first() { return null; },
            async run() {
              if (sql.startsWith("UPDATE reminders")) updates.push({ sql, values });
              return { success: true };
            }
          };
        },
        async run() { return { success: true }; }
      };
    }
  };
  return { db, updates };
}

test("scheduled workflow sends upcoming reminder through injected Telegram sender and marks it sent", async () => {
  const item = {
    id: 71,
    telegram_id: "test-user-1",
    vehicle_id: 9,
    title: "Проверить автомобиль",
    reminder_date: "2099-01-01",
    language: "ru"
  };
  const { db, updates } = createScheduledDb({ reminderRows: [item] });
  const sent = [];

  await runScheduled({}, { DB: db }, {
    sendMessage: async (payload) => {
      sent.push(payload);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
  });

  assert.equal(sent.length, 1);
  assert.equal(sent[0].chat_id, item.telegram_id);
  assert.match(sent[0].text, /Напоминание через 3 дня/);
  assert.equal(updates.length, 1);
  assert.match(updates[0].sql, /SET notified_before = 1/);
  assert.deepEqual(updates[0].values, [item.id, item.telegram_id, item.vehicle_id]);
});

test("scheduled workflow does not mark reminder sent when Telegram rejects the message", async () => {
  const item = {
    id: 72,
    telegram_id: "test-user-2",
    vehicle_id: 10,
    title: "Заменить масло",
    reminder_date: "2099-01-01",
    language: "ru"
  };
  const { db, updates } = createScheduledDb({ reminderRows: [item] });
  const originalError = console.error;
  console.error = () => {};
  try {
    await runScheduled({}, { DB: db }, {
      sendMessage: async () => new Response(JSON.stringify({ ok: false, description: "blocked" }), { status: 200 })
    });
  } finally {
    console.error = originalError;
  }

  assert.equal(updates.length, 0);
});
