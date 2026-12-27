import test from "node:test";
import assert from "node:assert/strict";
import { handleMiniAppApi } from "../../src/http/miniapp-api.js";

const origin = "https://mini.example";

test("Mini App API rejects requests until an exact origin is configured", async () => {
  const request = new Request("https://worker.example/api/v1/bootstrap", {
    headers: { Origin: origin }
  });
  const response = await handleMiniAppApi(request, { BOT_TOKEN: "token", DB: {} });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Origin not allowed" });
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
