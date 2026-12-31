import test from "node:test";
import assert from "node:assert/strict";
import { enrichVoiceDocumentIntent } from "../../src/telegram/voice-document-intent.js";

test("uses multilingual semantic fallback when deterministic parser cannot recognize a document request", async () => {
  let called = false;
  const result = await enrichVoiceDocumentIntent({
    ai: { run: async (model, input) => {
      called = true;
      assert.equal(model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
      assert.match(input.messages[1].content, /Transcript:/);
      return { response: { intent: "add_document", document_type: "license", expiry_date: "2027-05-26", confidence: 0.94 } };
    } },
    transcript: "Please keep track of my driving permit, it runs out on May 26, 2027",
    parsed: { intent: "unknown", status: "unrecognized", confidence: 0 },
    todayIso: "2026-12-29"
  });
  assert.equal(called, true);
  assert.equal(result.intent, "add_document");
  assert.deepEqual(result.data, { document_type: "license", expiry_date: "2027-05-26" });
});

test("does not override a recognized non-document command", async () => {
  let called = false;
  const parsed = { intent: "update_mileage", status: "needs_confirmation", confidence: 0.85, data: { mileage: 12345 } };
  const result = await enrichVoiceDocumentIntent({
    ai: { run: async () => { called = true; return {}; } },
    transcript: "Set mileage to 12345",
    parsed,
    todayIso: "2026-12-29"
  });
  assert.equal(called, false);
  assert.equal(result, parsed);
});

test("rejects incomplete, invalid-date, or low-confidence AI proposals", async () => {
  for (const response of [
    { intent: "add_document", document_type: "license", expiry_date: null, confidence: 0.99 },
    { intent: "add_document", document_type: "license", expiry_date: "2027-02-30", confidence: 0.99 },
    { intent: "add_document", document_type: "unknown", expiry_date: "2027-05-26", confidence: 0.99 },
    { intent: "add_document", document_type: "license", expiry_date: "2027-05-26", confidence: 0.4 },
    { intent: "other", document_type: "unknown", expiry_date: null, confidence: 0.99 }
  ]) {
    const parsed = { intent: "unknown", status: "unrecognized", confidence: 0 };
    const result = await enrichVoiceDocumentIntent({
      ai: { run: async () => ({ response }) },
      transcript: "unrecognized phrase",
      parsed,
      todayIso: "2026-12-29"
    });
    assert.equal(result, parsed);
  }
});

test("falls back safely when Workers AI is unavailable or fails", async () => {
  const parsed = { intent: "unknown", status: "unrecognized", confidence: 0 };
  assert.equal(await enrichVoiceDocumentIntent({ ai: null, transcript: "add my document", parsed }), parsed);
  assert.equal(await enrichVoiceDocumentIntent({
    ai: { run: async () => { throw new Error("offline"); } },
    transcript: "add my document",
    parsed
  }), parsed);
});
