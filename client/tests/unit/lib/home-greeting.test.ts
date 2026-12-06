import assert from "node:assert/strict";
import { test } from "node:test";
import { getHomeGreeting, millisecondsToNextMinute } from "../../../lib/home-greeting";

test("greetings follow local time at midnight and every day-period boundary", () => {
  const cases: [number, number, string][] = [
    [0, 0, "Good night"], [1, 18, "Good night"], [4, 59, "Good night"],
    [5, 0, "Good morning"], [11, 59, "Good morning"],
    [12, 0, "Good afternoon"], [16, 59, "Good afternoon"],
    [17, 0, "Good evening"], [20, 59, "Good evening"],
    [21, 0, "Good night"], [23, 59, "Good night"],
  ];
  for (const [hour, minute, expected] of cases) {
    // Local constructor deliberately avoids a UTC ISO timestamp.
    assert.equal(getHomeGreeting(new Date(2026, 11, 5, hour, minute)), expected, `${hour}:${minute}`);
  }
});

test("refresh aligns to the next local minute including midnight rollover", () => {
  assert.equal(millisecondsToNextMinute(new Date(2026, 11, 5, 23, 59, 59, 999)), 1);
  assert.equal(millisecondsToNextMinute(new Date(2026, 11, 5, 4, 59, 45, 250)), 14_750);
  assert.equal(millisecondsToNextMinute(new Date(2026, 11, 5, 12, 0, 0, 0)), 60_000);
});
