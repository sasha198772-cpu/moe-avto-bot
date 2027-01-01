import test from "node:test";
import assert from "node:assert/strict";
import { renderReminders } from "../../miniapp/js/screens/reminders.js";

test("reminders screen renders independent engine and transmission oil calculations", () => {
  const html = renderReminders({
    mileage: { mileage: 320695 },
    oils: [
      { oil_type: "engine", last_change_date: "01.12.2026", last_change_mileage: 320000, interval_km: 8000, notes: "5W-30" },
      { oil_type: "transmission", last_change_date: "01.10.2026", last_change_mileage: 315000, interval_km: 40000, notes: "ATF" }
    ],
    reminders: [],
    maintenance: []
  });
  assert.match(html, /Моторное масло/);
  assert.match(html, /Масло в коробке передач/);
  assert.match(html, /328\\s?000 км/);
  assert.match(html, /355\\s?000 км/);
  assert.match(html, /data-oil-type="engine"/);
  assert.match(html, /data-oil-type="transmission"/);
});

test("legacy engine oil settings remain visible while transmission starts independently", () => {
  const html = renderReminders({
    mileage: { mileage: 320695 },
    oil: { oil_change_mileage: 320000, oil_change_interval_km: 8000 },
    reminders: [],
    maintenance: []
  });
  assert.match(html, /Моторное масло/);
  assert.match(html, /328,000 км/);
  assert.match(html, /Масло в коробке передач/);
  assert.match(html, /data-oil-type="transmission"/);
});
