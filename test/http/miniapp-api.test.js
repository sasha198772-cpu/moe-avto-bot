import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { handleMiniAppApi } from "../../src/http/miniapp-api.js";
import { validateTelegramWebAppInitData } from "../../src/telegram/webapp-auth.js";

const origin = "https://mini.example";

test("Mini App voice command route accepts only authenticated multipart audio", async () => {
  const token = "123456:API_TEST_TOKEN";
  const now = Math.floor(Date.now() / 1000);
  const fields = {
    auth_date: String(now),
    query_id: "MINI_APP_VOICE_TEST",
    user: JSON.stringify({ id: 987654321, first_name: "Mini App Test" })
  };
  const encoder = new TextEncoder();
  const check = Object.entries(fields)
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
  const digest = new Uint8Array(await webcrypto.subtle.sign("HMAC", secondKey, encoder.encode(check)));
  const hash = Array.from(digest, value => value.toString(16).padStart(2, "0")).join("");
  const initData = new URLSearchParams({ ...fields, hash }).toString();
  const request = new Request("https://worker.example/api/v1/voice/command", {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: `tma ${initData}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ audio: "not-audio" })
  });
  const response = await handleMiniAppApi(request, {
    MINI_APP_ORIGIN: origin,
    BOT_TOKEN: token,
    DB: {}
  });
  assert.equal(response.status, 415);
  assert.deepEqual(await response.json(), { ok: false, error: "Voice audio must be sent as multipart/form-data" });
});

import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { handleMiniAppApi } from "../../src/http/miniapp-api.js";
import { validateTelegramWebAppInitData } from "../../src/telegram/webapp-auth.js";

const origin = "https://mini.example";

test("Mini App API rejects requests until an exact origin is configured", async () => {
  const request = new Request("https://worker.example/api/v1/bootstrap", {
    headers: { Origin: origin }
  });
  const response = await handleMiniAppApi(request, { BOT_TOKEN: "token", DB: {} });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Mini App origin is not configured" });
});

test("Mini App API rejects an unapproved browser origin", async () => {
  const request = new Request("https://worker.example/api/v1/bootstrap", {
    headers: { Origin: "https://attacker.example" }
  });
  const response = await handleMiniAppApi(request, {
    MINI_APP_ORIGIN: origin,
    BOT_TOKEN: "token",
    DB: {}
  });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});

test("Mini App API answers CORS preflight without requiring a user session", async () => {
  const request = new Request("https://worker.example/api/v1/bootstrap", {
    method: "OPTIONS",
    headers: { Origin: origin }
  });
  const response = await handleMiniAppApi(request, { MINI_APP_ORIGIN: origin });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.match(response.headers.get("Access-Control-Allow-Headers"), /Authorization/);
  assert.match(response.headers.get("Access-Control-Allow-Headers"), /X-Confirm-Delete/);
  assert.match(response.headers.get("Access-Control-Allow-Methods"), /PUT/);
});

test("Mini App API requires Telegram authorization", async () => {
  const request = new Request("https://worker.example/api/v1/bootstrap", {
    headers: { Origin: origin }
  });
  const response = await handleMiniAppApi(request, {
    MINI_APP_ORIGIN: origin,
    BOT_TOKEN: "token",
    DB: {}
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Telegram authorization required" });
});

test("Mini App API rejects invalid Telegram signatures as unauthorized", async () => {
  const request = new Request("https://worker.example/api/v1/bootstrap", {
    headers: { Origin: origin, Authorization: "tma user=%7B%22id%22%3A1%7D" }
  });
  const response = await handleMiniAppApi(request, {
    MINI_APP_ORIGIN: origin,
    BOT_TOKEN: "token",
    DB: {}
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { ok: false, error: "Invalid Telegram Mini App initData" });
});

test("Mini App API derives the account owner only from verified Telegram initData", async () => {
  const token = "123456:API_TEST_TOKEN";
  const now = Math.floor(Date.now() / 1000);
  const fields = {
    auth_date: String(now),
    query_id: "MINI_APP_TEST_QUERY",
    user: JSON.stringify({ id: 987654321, first_name: "Mini App Test" })
  };
  const encoder = new TextEncoder();
  const check = Object.entries(fields)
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
  const digest = new Uint8Array(await webcrypto.subtle.sign("HMAC", secondKey, encoder.encode(check)));
  const hash = Array.from(digest, (value) => value.toString(16).padStart(2, "0")).join("");
  const initData = new URLSearchParams({ ...fields, hash }).toString();
  const verified = await validateTelegramWebAppInitData(initData, token);
  assert.equal(verified.user.id, 987654321);
  let values;
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          values = args;
          return { async run() { return { success: true }; } };
        }
      };
    }
  };
  const request = new Request("https://worker.example/api/v1/me/language", {
    method: "PATCH",
    headers: {
      Origin: origin,
      Authorization: `tma ${initData}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ language: "kk" })
  });
  const response = await handleMiniAppApi(request, {
    MINI_APP_ORIGIN: origin,
    BOT_TOKEN: token,
    DB: db
  });
  assert.equal(response.status, 200);
  assert.deepEqual(values, ["987654321", "kk"]);
  assert.deepEqual(await response.json(), { ok: true, data: { updated: true } });
});
