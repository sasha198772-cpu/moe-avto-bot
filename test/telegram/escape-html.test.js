import test from "node:test";
import assert from "node:assert/strict";
import { escapeHtml } from "../../src/telegram/escape-html.js";

test("escapes HTML-sensitive ampersands and angle brackets", () => {
  assert.equal(escapeHtml("A & B <car>"), "A &amp; B &lt;car&gt;");
});

test("escapes ampersands before introducing entities", () => {
  assert.equal(escapeHtml("&lt;"), "&amp;lt;");
});

test("preserves legacy nullish and quote behavior", () => {
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml('"quoted"'), '"quoted"');
});
