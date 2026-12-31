import test from "node:test";
import assert from "node:assert/strict";
import { getVoiceAssistantTranscript } from "../../src/telegram/command-routing.js";

const labels = new Map([["🚗 Мой автомобиль", "my_vehicle"]]);

test("slash commands are routed to the command handler, not voice intent parsing", () => {
  for (const command of ["/start", "/cancel", "/help", "/start@moe_avto_bot"]) {
    assert.equal(getVoiceAssistantTranscript({
      voiceTranscript: null,
      rawText: command,
      actionByLabel: labels,
      voiceConversationState: null
    }), null);
  }
});

test("ordinary text is still offered to the voice intent parser", () => {
  assert.equal(getVoiceAssistantTranscript({
    voiceTranscript: null,
    rawText: "Итоги расходов",
    actionByLabel: labels,
    voiceConversationState: null
  }), "Итоги расходов");
});

test("voice transcripts keep their existing priority", () => {
  assert.equal(getVoiceAssistantTranscript({
    voiceTranscript: "Расход 5000 бензин",
    rawText: "/start",
    actionByLabel: labels,
    voiceConversationState: null
  }), "Расход 5000 бензин");
});

test("menu button labels and active conversation replies are not parsed as new intents", () => {
  assert.equal(getVoiceAssistantTranscript({
    voiceTranscript: null,
    rawText: "🚗 Мой автомобиль",
    actionByLabel: labels,
    voiceConversationState: null
  }), null);
  assert.equal(getVoiceAssistantTranscript({
    voiceTranscript: null,
    rawText: "Продолжить",
    actionByLabel: labels,
    voiceConversationState: { step: "voice_review" }
  }), null);
});
