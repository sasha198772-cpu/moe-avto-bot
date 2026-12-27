const ENGINE_TYPES = {
  kk: [
    { label: "⛽ Бензин", value: "Бензин" },
    { label: "🛢️ Дизель", value: "Дизель" },
    { label: "🔋 Гибрид", value: "Гибрид" },
    { label: "⚡ Электр", value: "Электр" }
  ],
  ru: [
    { label: "⛽ Бензин", value: "Бензин" },
    { label: "🛢️ Дизель", value: "Дизель" },
    { label: "🔋 Гибрид", value: "Гибрид" },
    { label: "⚡ Электрический", value: "Электрический" }
  ],
  en: [
    { label: "⛽ Petrol", value: "Petrol" },
    { label: "🛢️ Diesel", value: "Diesel" },
    { label: "🔋 Hybrid", value: "Hybrid" },
    { label: "⚡ Electric", value: "Electric" }
  ]
};

function getEngineTypes(locale) {
  return ENGINE_TYPES[locale] || ENGINE_TYPES.ru;
}

export function getVehicleEngineOptions(locale) {
  return getEngineTypes(locale).map(({ label }) => label);
}

export function getVehicleEngineKeyboard(locale) {
  const options = getVehicleEngineOptions(locale);
  return {
    keyboard: [
      [{ text: options[0] }, { text: options[1] }],
      [{ text: options[2] }, { text: options[3] }]
    ],
    resize_keyboard: true
  };
}

export function getVehicleEngineValue(value, locale) {
  const normalized = String(value ?? "").trim();
  return getEngineTypes(locale).find(({ label }) => label === normalized)?.value ?? null;
}

export function isVehicleEngineOption(value, locale) {
  return getVehicleEngineValue(value, locale) !== null;
}
