import test from "node:test";
import assert from "node:assert/strict";
import { parseDayMonthYear, parseISODate, getKazakhstanToday, daysUntilISODate } from "../../src/domain/dates.js";

test("strictly parses valid DD.MM.YYYY dates to ISO format", () => {
  assert.deepEqual(parseDayMonthYear("27.12.2026"), {day:27,month:12,year:2026,isoDate:"2026-12-27"});
  assert.deepEqual(parseDayMonthYear("29.02.2024"), {day:29,month:2,year:2024,isoDate:"2024-02-29"});
});

test("rejects malformed and impossible calendar dates", () => {
  for (const value of ["1.2.2026","27/12/2026"," 27.12.2026","27.12.2026 ","29.02.2025","31.04.2026","00.12.2026","27.13.2026",""]) {
    assert.equal(parseDayMonthYear(value), null, value);
  }
});

test("calculates the Kazakhstan calendar day using UTC+5", () => {
  const utc = Date.UTC(2026, 11, 26, 20, 0, 0);
  assert.equal(getKazakhstanToday(utc), "2026-12-27");
});

test("calculates whole calendar days until or since an ISO date", () => {
  assert.equal(daysUntilISODate("2027-01-01", "2026-12-27"), 5);
  assert.equal(daysUntilISODate("2026-12-27", "2026-12-27"), 0);
  assert.equal(daysUntilISODate("2026-12-26", "2026-12-27"), -1);
});


test("strictly parses valid ISO dates and rejects impossible ones", () => {
  assert.deepEqual(parseISODate("2028-02-29"), {year:2028,month:2,day:29,isoDate:"2028-02-29"});
  for (const value of ["2027-02-29","2027-13-01","2027-04-31","27.12.2026",""]) {
    assert.equal(parseISODate(value), null, value);
  }
});
