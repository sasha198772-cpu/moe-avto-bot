import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

test("Worker entry module loads with its extracted domain dependency", () => {
  assert.equal(typeof worker.fetch, "function");
  assert.equal(typeof worker.scheduled, "function");
});

test("Worker preserves the existing health-check response", async () => {
  const response = await worker.fetch(new Request("https://worker.example/"), {});
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "Автомобильный помощник работает!");
});

test("Worker routes Mini App API paths to the guarded HTTP adapter", async () => {
  const response = await worker.fetch(new Request("https://worker.example/api/v1/bootstrap", {
    headers: { Origin: "https://mini.example" }
  }), {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Mini App origin is not configured" });
});
