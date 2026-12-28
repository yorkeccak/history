import test from "node:test";
import assert from "node:assert/strict";
import { formatTime } from "../src/lib/metrics-calculator.ts";

test("formatTime rounds minutes before splitting into hours", () => {
  assert.equal(formatTime(0.4), "< 1m");
  assert.equal(formatTime(59.4), "59m");
  assert.equal(formatTime(59.6), "1h");
  assert.equal(formatTime(60), "1h");
  assert.equal(formatTime(119.6), "2h");
  assert.equal(formatTime(125), "2h 5m");
});
