export function getVehicleEngineOptions(locale) {
  if (locale === "kk") return ["Бензин", "Дизель", "Гибрид", "Электр"];
  if (locale === "en") return ["Petrol", "Diesel", "Hybrid", "Electric"];
  return ["Бензин", "Дизель", "Гибрид", "Электрический"];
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

export function isVehicleEngineOption(value, locale) {
  return getVehicleEngineOptions(locale).includes(String(value ?? "").trim());
}
