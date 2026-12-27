import test from "node:test";
import assert from "node:assert/strict";
import {
  getVehicleEngineOptions,
  getVehicleEngineKeyboard,
  getVehicleEngineValue,
  isVehicleEngineOption
} from "../../src/telegram/vehicle-engine.js";

test("vehicle engine options are localized and include emoji labels", () => {
  assert.deepEqual(getVehicleEngineOptions("kk"), ["⛽ Бензин", "🛢️ Дизель", "🔋 Гибрид", "⚡ Электр"]);
  assert.deepEqual(getVehicleEngineOptions("ru"), ["⛽ Бензин", "🛢️ Дизель", "🔋 Гибрид", "⚡ Электрический"]);
  assert.deepEqual(getVehicleEngineOptions("en"), ["⛽ Petrol", "🛢️ Diesel", "🔋 Hybrid", "⚡ Electric"]);
});

test("vehicle engine keyboard presents four emoji choices in two rows", () => {
  assert.deepEqual(getVehicleEngineKeyboard("ru"), {
    keyboard: [
      [{ text: "⛽ Бензин" }, { text: "🛢️ Дизель" }],
      [{ text: "🔋 Гибрид" }, { text: "⚡ Электрический" }]
    ],
    resize_keyboard: true
  });
});

test("emoji button labels map to the existing canonical engine values", () => {
  assert.deepEqual(
    getVehicleEngineOptions("kk").map((label) => getVehicleEngineValue(label, "kk")),
    ["Бензин", "Дизель", "Гибрид", "Электр"]
  );
  assert.deepEqual(
    getVehicleEngineOptions("ru").map((label) => getVehicleEngineValue(label, "ru")),
    ["Бензин", "Дизель", "Гибрид", "Электрический"]
  );
  assert.deepEqual(
    getVehicleEngineOptions("en").map((label) => getVehicleEngineValue(label, "en")),
    ["Petrol", "Diesel", "Hybrid", "Electric"]
  );
});

test("vehicle engine validation accepts only localized emoji button labels", () => {
  for (const locale of ["kk", "ru", "en"]) {
    for (const option of getVehicleEngineOptions(locale)) {
      assert.equal(isVehicleEngineOption(option, locale), true);
    }
  }
  assert.equal(isVehicleEngineOption("дизель", "en"), false);
  assert.equal(isVehicleEngineOption("2.8", "ru"), false);
  assert.equal(isVehicleEngineOption("газ", "ru"), false);
});
