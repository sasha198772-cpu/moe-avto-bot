const MODEL_ID = "@cf/openai/whisper-large-v3-turbo";
const MAX_VOICE_BYTES = 8 * 1024 * 1024;
const MAX_VOICE_SECONDS = 12;

export class VoiceInputError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "VoiceInputError";
    this.code = code;
  }
}

/**
 * Transcribe an audio blob supplied by an authenticated Mini App request.
 * Audio is processed in memory and is never persisted.
 */
export async function transcribeVoiceAudio({ audio, durationSeconds, ai }) {
  if (!ai?.run) throw new VoiceInputError("NOT_CONFIGURED", "Голосовой ввод пока недоступен.");
  if (Number(durationSeconds) > MAX_VOICE_SECONDS) {
    throw new VoiceInputError("TOO_LONG", "Голосовая запись слишком длинная. Максимум — около 10 секунд.");
  }
  if (!(audio instanceof ArrayBuffer) || !audio.byteLength || audio.byteLength > MAX_VOICE_BYTES) {
    throw new VoiceInputError("INVALID_AUDIO_SIZE", "Не удалось обработать аудиофайл. Попробуйте записать короче.");
  }
  let result;
  try {
    result = await ai.run(MODEL_ID, { audio: toBase64(audio), task: "transcribe" });
  } catch (error) {
    console.error("Workers AI voice transcription failed:", error instanceof Error ? error.name : "unknown error");
    throw new VoiceInputError("TRANSCRIPTION_FAILED", "Не получилось распознать речь. Попробуйте ещё раз или напишите текстом.");
  }
  const transcript = typeof result?.text === "string" ? result.text.trim() : "";
  if (!transcript) throw new VoiceInputError("EMPTY_TRANSCRIPT", "Не удалось разобрать речь. Попробуйте записать сообщение ещё раз.");
  return transcript;
}

function toBase64(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let binary = "";
  const chunkSize = 0x8000;

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

/**
 * Download a Telegram voice note and transcribe it with Cloudflare Workers AI.
 * No transcript is stored here; callers decide how to validate and confirm it.
 */
export async function transcribeTelegramVoice({
  botToken,
  voice,
  ai,
  language,
  fetchImplementation = fetch
}) {
  if (!botToken || !voice?.file_id || !ai?.run) {
    throw new VoiceInputError("NOT_CONFIGURED", "Голосовой ввод пока недоступен.");
  }

  if (Number(voice.duration) > MAX_VOICE_SECONDS) {
    throw new VoiceInputError("TOO_LONG", "Голосовое сообщение слишком длинное. Максимум — около 10 секунд.");
  }

  if (Number(voice.file_size) > MAX_VOICE_BYTES) {
    throw new VoiceInputError("TOO_LARGE", "Голосовое сообщение слишком большое. Попробуйте записать короче.");
  }

  const telegramApi = "https://api.telegram.org/bot" + botToken;
  let fileInfoResponse;
  try {
    fileInfoResponse = await fetchImplementation(telegramApi + "/getFile?file_id=" + encodeURIComponent(voice.file_id));
  } catch {
    throw new VoiceInputError("TELEGRAM_FILE_INFO", "Не удалось получить голосовое сообщение из Telegram.");
  }

  if (!fileInfoResponse.ok) {
    throw new VoiceInputError("TELEGRAM_FILE_INFO", "Не удалось получить голосовое сообщение из Telegram.");
  }

  const fileInfo = await fileInfoResponse.json();
  const filePath = fileInfo?.result?.file_path;
  if (!fileInfo?.ok || typeof filePath !== "string" || !filePath) {
    throw new VoiceInputError("TELEGRAM_FILE_INFO", "Telegram не вернул файл голосового сообщения.");
  }

  let audioResponse;
  try {
    audioResponse = await fetchImplementation("https://api.telegram.org/file/bot" + botToken + "/" + filePath);
  } catch {
    throw new VoiceInputError("TELEGRAM_DOWNLOAD", "Не удалось скачать голосовое сообщение.");
  }
  if (!audioResponse.ok) {
    throw new VoiceInputError("TELEGRAM_DOWNLOAD", "Не удалось скачать голосовое сообщение.");
  }

  let audio;
  try {
    audio = await audioResponse.arrayBuffer();
  } catch {
    throw new VoiceInputError("TELEGRAM_DOWNLOAD", "Не удалось прочитать голосовое сообщение.");
  }
  if (!audio.byteLength || audio.byteLength > MAX_VOICE_BYTES) {
    throw new VoiceInputError("INVALID_AUDIO_SIZE", "Не удалось обработать аудиофайл. Попробуйте записать короче.");
  }

  if (!ai?.run) throw new VoiceInputError("NOT_CONFIGURED", "Голосовой ввод пока недоступен.");
  let result;
  try {
    result = await ai.run(MODEL_ID, {
      audio: toBase64(audio),
      task: "transcribe",
      ...(language ? { language } : {})
    });
  } catch (error) {
    console.error("Workers AI voice transcription failed:", error instanceof Error ? error.name : "unknown error");
    throw new VoiceInputError("TRANSCRIPTION_FAILED", "Не получилось распознать речь. Попробуйте ещё раз или напишите текстом.");
  }
  const transcript = typeof result?.text === "string" ? result.text.trim() : "";
  if (!transcript) throw new VoiceInputError("EMPTY_TRANSCRIPT", "Не удалось разобрать речь. Попробуйте записать сообщение ещё раз.");
  return transcript;
}
