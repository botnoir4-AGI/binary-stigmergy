import test from "node:test";
import assert from "node:assert/strict";
import { TYPE, mergeSignal, inspectSignal } from "../worker/protocol.js";

test("ATTRACT signals merge by bitwise OR", () => {
  assert.equal(mergeSignal(0x20, 0x0f), 0x2f);
});

test("REPEL replaces an existing signal", () => {
  assert.equal(mergeSignal(0x2f, 0x4b), 0x4b);
});

test("LOCK type survives a later ATTRACT deposit", () => {
  assert.equal(mergeSignal(0x80, 0x2f), 0xaf);
});

test("sense reports ATTRACT action and halves TTL", () => {
  assert.deepEqual(inspectSignal(0x2f), {
    value: 0x2b, type: TYPE.ATTRACT, intensity: 5, ttl: 3,
    action: true, delete: false,
  });
});

test("TTL 1 evaporates and requests deletion", () => {
  assert.deepEqual(inspectSignal(0x29), {
    value: 0, type: 0, intensity: 0, ttl: 0,
    action: false, evaporated: true, delete: true,
  });
});

test("REPEL never triggers ATTRACT action", () => {
  assert.equal(inspectSignal(0x6f).action, false);
});

test("intensity below threshold does not trigger action", () => {
  assert.equal(inspectSignal(0x0f).action, false);
});
