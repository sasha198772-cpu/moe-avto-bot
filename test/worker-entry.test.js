import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

test("Worker entry module loads with its extracted domain dependency", () => {
  assert.equal(typeof worker.fetch, "function");
  assert.equal(typeof worker.scheduled, "function");
});
