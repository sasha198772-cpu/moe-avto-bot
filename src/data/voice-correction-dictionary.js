/**
 * Per-user confirmed voice correction dictionary.
 * Stores only short word substitutions; never audio or transcript history.
 */
const MAX_RULES_PER_USER = 100;

// Never let a personal substitution rewrite negation, confirmation, cancellation,
// or command-control words. A mistaken rule here could change the meaning of a command.
const RESERVED_CONTROL_WORDS = new Set([
  "не", "нет", "да", "ага", "иә", "ия", "жоқ", "жоқ", "no", "yes", "not",
  "отмена", "отменить", "cancel", "болдырмау", "подтвердить", "подтверждаю",
  "confirm", "continue", "продолжить", "жалғастыру", "исправить", "correct",
  "сохранить", "сохрани", "запомни", "удали", "удалить", "delete",
  "добавь", "добавить", "обнови", "обновить", "измени", "изменить",
  "замени", "заменить", "переключи", "переключить", "сменить", "на", "как", "as", "to"
]);

function cleanWord(value) {
  const word = String(value ?? "").normalize("NFKC").trim();
  if (!/^[\p{L}\p{N}_-]{2,40}$/u.test(word)) return null;
  if (RESERVED_CONTROL_WORDS.has(word.toLocaleLowerCase())) return null;
  return word;
}

export function detectSingleWordCorrection(originalText, correctedText) {
  const tokenize = (value) => String(value ?? "").normalize("NFKC").match(/[\p{L}\p{N}_-]+/gu) || [];
  const before = tokenize(originalText);
  const after = tokenize(correctedText);
  if (!before.length || before.length !== after.length) return null;
  let changedIndex = -1;
  for (let i = 0; i < before.length; i += 1) {
    if (before[i].toLocaleLowerCase() === after[i].toLocaleLowerCase()) continue;
    if (changedIndex !== -1) return null;
    changedIndex = i;
  }
  if (changedIndex === -1) return null;
  const fromWord = cleanWord(before[changedIndex]);
  const toWord = cleanWord(after[changedIndex]);
  if (!fromWord || !toWord || fromWord.toLocaleLowerCase() === toWord.toLocaleLowerCase()) return null;
  if (/\d/u.test(fromWord) || /\d/u.test(toWord)) return null;
  return { from_word: fromWord, to_word: toWord };
}

export async function listVoiceCorrectionRules(db, telegramId) {
  const result = await db.prepare(
    "SELECT id, from_word, to_word, created_at FROM voice_correction_dictionary WHERE telegram_id = ? ORDER BY id ASC"
  ).bind(String(telegramId)).all();
  return result?.results || [];
}

export async function saveVoiceCorrectionRule(db, telegramId, fromWord, toWord) {
  const from = cleanWord(fromWord);
  const to = cleanWord(toWord);
  if (!from || !to || from.toLocaleLowerCase() === to.toLocaleLowerCase()) throw new Error("Invalid voice correction rule");
  // SQLite's built-in lower() is ASCII-only unless ICU is enabled. Normalize
  // in JavaScript so Cyrillic/Kazakh case variants share one canonical key.
  const canonicalFrom = from.toLowerCase();
  const existing = await db.prepare(
    "SELECT id FROM voice_correction_dictionary WHERE telegram_id = ? AND from_word = ?"
  ).bind(String(telegramId), canonicalFrom).first();
  if (existing) {
    return db.prepare(
      "UPDATE voice_correction_dictionary SET to_word = ?, created_at = CURRENT_TIMESTAMP WHERE telegram_id = ? AND id = ?"
    ).bind(to, String(telegramId), existing.id).run();
  }
  const count = await db.prepare(
    "SELECT COUNT(*) AS total FROM voice_correction_dictionary WHERE telegram_id = ?"
  ).bind(String(telegramId)).first();
  if (Number(count?.total || 0) >= MAX_RULES_PER_USER) throw new Error("Voice correction dictionary is full");
  return db.prepare(
    "INSERT INTO voice_correction_dictionary (telegram_id, from_word, to_word) VALUES (?, ?, ?)"
  ).bind(String(telegramId), canonicalFrom, to).run();
}

export async function deleteVoiceCorrectionRule(db, telegramId, ruleId) {
  const id = Number(ruleId);
  if (!Number.isSafeInteger(id) || id <= 0) return { meta: { changes: 0 } };
  return db.prepare(
    "DELETE FROM voice_correction_dictionary WHERE telegram_id = ? AND id = ?"
  ).bind(String(telegramId), id).run();
}
