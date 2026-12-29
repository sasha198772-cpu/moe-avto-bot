import test from "node:test";
import assert from "node:assert/strict";
import { transcribeTelegramVoice, VoiceInputError } from "../../src/telegram/voice-input.js";

function createFetchMock() {
  const calls = [];
  const fetchImplementation = async (url) => {
    calls.push(String(url));
    if (String(url).includes("/getFile?")) {
      return new Response(JSON.stringify({ ok: true, result: { file_path: "voice/file.oga" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
  };
  return { calls, fetchImplementation };
}

test("downloads Telegram voice from the dedicated file endpoint and sends base64 audio to Workers AI", async () => {
  const { calls, fetchImplementation } = createFetchMock();
  let modelId;
  let input;
  const ai = {
    async run(model, payload) {
      modelId = model;
      input = payload;
      return { text: "  Заправка 15000 тенге  " };
    }
  };

  const transcript = await transcribeTelegramVoice({
    botToken: "test-token",
    voice: { file_id: "voice-id", duration: 8, file_size: 4 },
    ai,
    language: "ru",
    fetchImplementation
  });

  assert.equal(transcript, "Заправка 15000 тенге");
  assert.equal(modelId, "@cf/openai/whisper-large-v3-turbo");
  assert.equal(input.audio, "AQIDBA==");
  assert.equal(input.task, "transcribe");
  assert.equal(input.language, "ru");
  assert.equal(calls.length, 2);
  assert.equal(calls[1], "https://api.telegram.org/file/bottest-token/voice/file.oga");
});

test("rejects voice notes over the 10-second product limit plus technical margin before downloading", async () => {
  let calls = 0;
  await assert.rejects(
    transcribeTelegramVoice({
      botToken: "test-token",
      voice: { file_id: "voice-id", duration: 13, file_size: 4 },
      ai: { run: async () => ({ text: "ignored" }) },
      fetchImplementation: async () => { calls += 1; return new Response("{}"); }
    }),
    (error) => error instanceof VoiceInputError && error.code === "TOO_LONG"
  );
  assert.equal(calls, 0);
});

test("rejects an empty transcription", async () => {
  const { fetchImplementation } = createFetchMock();
  await assert.rejects(
    transcribeTelegramVoice({
      botToken: "test-token",
      voice: { file_id: "voice-id", duration: 5, file_size: 4 },
      ai: { run: async () => ({ text: "   " }) },
      fetchImplementation
    }),
    (error) => error instanceof VoiceInputError && error.code === "EMPTY_TRANSCRIPT"
  );
});

test("converts Workers AI outages into a safe retryable voice-input error", async () => {
  const { fetchImplementation } = createFetchMock();
  await assert.rejects(
    transcribeTelegramVoice({
      botToken: "test-token",
      voice: { file_id: "voice-id", duration: 5, file_size: 4 },
      ai: { run: async () => { throw new Error("Workers AI temporarily unavailable"); } },
      fetchImplementation
    }),
    (error) => error instanceof VoiceInputError &&
      error.code === "TRANSCRIPTION_FAILED" &&
      !error.message.includes("temporarily unavailable")
  );
});

test("sanitizes Telegram download errors without exposing the bot token", async () => {
  await assert.rejects(
    transcribeTelegramVoice({
      botToken: "secret-token-value",
      voice: { file_id: "voice-id", duration: 5, file_size: 4 },
      ai: { run: async () => ({ text: "ignored" }) },
      fetchImplementation: async () => { throw new Error("request failed for https://api.telegram.org/botsecret-token-value/getFile"); }
    }),
    (error) => error instanceof VoiceInputError &&
      error.code === "TELEGRAM_FILE_INFO" &&
      !error.message.includes("secret-token-value")
  );
});
