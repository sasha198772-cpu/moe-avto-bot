import test from "node:test";
import assert from "node:assert/strict";
import { getSkipButtonText, getSkipKeyboard, isOptionalFieldSkip } from "../../src/telegram/optional-field.js";

test("skip button text is localized for all supported languages", () => {
  assert.equal(getSkipButtonText("kk"), "⏭️ Өткізу");
  assert.equal(getSkipButtonText("ru"), "⏭️ Пропустить");
  assert.equal(getSkipButtonText("en"), "⏭️ Skip");
});

test("skip keyboard contains only the localized skip action", () => {
  assert.deepEqual(getSkipKeyboard("kk"), {
    keyboard: [[{ text: "⏭️ Өткізу" }]],
    resize_keyboard: true
  });
  assert.deepEqual(getSkipKeyboard("ru"), {
    keyboard: [[{ text: "⏭️ Пропустить" }]],
    resize_keyboard: true
  });
  assert.deepEqual(getSkipKeyboard("en"), {
    keyboard: [[{ text: "⏭️ Skip" }]],
    resize_keyboard: true
  });
});

test("skip handler accepts localized button and legacy typed no values", () => {
  assert.equal(isOptionalFieldSkip("⏭️ Өткізу", "kk"), true);
  assert.equal(isOptionalFieldSkip("⏭️ Пропустить", "ru"), true);
  assert.equal(isOptionalFieldSkip("⏭️ Skip", "en"), true);
  assert.equal(isOptionalFieldSkip("жоқ", "kk"), true);
  assert.equal(isOptionalFieldSkip("нет", "ru"), true);
  assert.equal(isOptionalFieldSkip("no", "en"), true);
  assert.equal(isOptionalFieldSkip("2.8", "ru"), false);
});
