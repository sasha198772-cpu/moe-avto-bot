import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { validateTelegramWebAppInitData } from "../../src/telegram/webapp-auth.js";

const encoder = new TextEncoder();
const token = "123456:TEST_BOT_TOKEN";
const nowSeconds = 1_800_000_000;

async function signInitData(fields) {
  const dataCheckString = Object.entries(fields)
    .filter(([key]) => key !== "hash")
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const firstKey = await webcrypto.subtle.importKey(
    "raw", encoder.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const secret = await webcrypto.subtle.sign("HMAC", firstKey, encoder.encode(token));
  const secondKey = await webcrypto.subtle.importKey(
    "raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const digest = new Uint8Array(await webcrypto.subtle.sign("HMAC", secondKey, encoder.encode(dataCheckString)));
  const hash = Array.from(digest, (value) => value.toString(16).padStart(2, "0")).join("");
  return new URLSearchParams({ ...fields, hash }).toString();
}

function baseFields(overrides = {}) {
  return {
    auth_date: String(nowSeconds - 60),
    query_id: "AAEAAAE",
    user: JSON.stringify({ id: 123456789, first_name: "Test", username: "test_user", language_code: "ru" }),
    ...overrides
  };
}

test("accepts correctly signed Telegram initData and returns a minimal trusted identity", async () => {
  const raw = await signInitData(baseFields());
  const result = await validateTelegramWebAppInitData(raw, token, { nowSeconds });
  assert.deepEqual(result, {
    user: { id: 123456789, first_name: "Test", username: "test_user", language_code: "ru", last_name: undefined },
    authDate: nowSeconds - 60
  });
});

test("includes Telegram signature field in bot-token HMAC validation", async () => {
  const raw = await signInitData(baseFields({ signature: "telegram-ed25519-signature" }));
  const result = await validateTelegramWebAppInitData(raw, token, { nowSeconds });
  assert.equal(result.user.id, 123456789);
  const modified = raw.replace("telegram-ed25519-signature", "modified-signature");
  await assert.rejects(validateTelegramWebAppInitData(modified, token, { nowSeconds }));
});

test("rejects a modified user payload", async () => {
  const raw = await signInitData(baseFields());
  const modified = raw.replace("Test", "Attacker");
  await assert.rejects(validateTelegramWebAppInitData(modified, token, { nowSeconds }));
});

test("rejects expired and future-dated initData", async () => {
  const expired = await signInitData(baseFields({ auth_date: String(nowSeconds - 3601) }));
  await assert.rejects(validateTelegramWebAppInitData(expired, token, { nowSeconds }));
  const future = await signInitData(baseFields({ auth_date: String(nowSeconds + 31) }));
  await assert.rejects(validateTelegramWebAppInitData(future, token, { nowSeconds }));
});

test("rejects missing fields, duplicate keys, invalid users, and oversized input", async () => {
  await assert.rejects(validateTelegramWebAppInitData("auth_date=1", token, { nowSeconds }));
  const signed = await signInitData(baseFields());
  await assert.rejects(validateTelegramWebAppInitData(`${signed}&user=%7B%22id%22%3A1%7D`, token, { nowSeconds }));
  const invalidUser = await signInitData(baseFields({ user: JSON.stringify({ id: -1 }) }));
  await assert.rejects(validateTelegramWebAppInitData(invalidUser, token, { nowSeconds }));
  await assert.rejects(validateTelegramWebAppInitData("x".repeat(16 * 1024 + 1), token, { nowSeconds }));
});

test("rejects data signed with another bot token", async () => {
  const raw = await signInitData(baseFields());
  await assert.rejects(validateTelegramWebAppInitData(raw, "999999:OTHER_TOKEN", { nowSeconds }));
});
