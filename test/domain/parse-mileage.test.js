import test from "node:test";
import assert from "node:assert/strict";
import { parseMileage } from "../../src/domain/parse-mileage.js";

test("accepts plain integer mileage", () => {
  assert.equal(parseMileage("0"), 0);
  assert.equal(parseMileage("319740"), 319740);
  assert.equal(parseMileage(319740), 319740);
});

test("accepts correctly grouped spaces and dots", () => {
  assert.equal(parseMileage("319 740"), 319740);
  assert.equal(parseMileage("319.740"), 319740);
  assert.equal(parseMileage("1 234 567"), 1234567);
  assert.equal(parseMileage("1.234.567"), 1234567);
});

test("trims surrounding whitespace", () => {
  assert.equal(parseMileage("  319 740  "), 319740);
});

test("rejects malformed grouping and non-integer formats", () => {
  for (const value of [
    "",
    " ",
    "12 34",
    "1234 567",
    "12.34",
    "1,234",
    "12,5",
    "-100",
    "+100",
    "1.5",
    "abc",
    "1 234.567"
  ]) {
    assert.ok(Number.isNaN(parseMileage(value)), `expected NaN for ${JSON.stringify(value)}`);
  }
});

test("rejects values outside JavaScript safe integer range", () => {
  assert.ok(Number.isNaN(parseMileage("9007199254740992")));
});
