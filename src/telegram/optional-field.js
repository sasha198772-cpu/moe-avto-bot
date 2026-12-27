export function getSkipButtonText(locale) {
  if (locale === "kk") return "⏭️ Өткізу";
  if (locale === "en") return "⏭️ Skip";
  return "⏭️ Пропустить";
}

export function getSkipKeyboard(locale) {
  return {
    keyboard: [[{ text: getSkipButtonText(locale) }]],
    resize_keyboard: true
  };
}

export function isOptionalFieldSkip(value, locale) {
  const normalized = String(value ?? "").trim().toLowerCase();
  return [
    "⏭️ өткізу".toLowerCase(),
    "⏭️ пропустить".toLowerCase(),
    "⏭️ skip",
    "нет",
    "жоқ",
    "no"
  ].includes(normalized);
}
