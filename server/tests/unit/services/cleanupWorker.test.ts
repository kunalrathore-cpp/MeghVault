import assert from "node:assert/strict";
import { test } from "node:test";
import { startCleanupWorker } from "../../../services/cleanupWorker.service.js";

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test("DNS outage backs off without log spam, then recovers and resets scheduling", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const warnings: string[] = [];
  const recoveries: string[] = [];
  const worker = startCleanupWorker(async () => {
    if (++calls <= 2) throw Object.assign(new Error("DNS unavailable"), { code: "EAI_AGAIN" });
  }, { intervalMs: 100, maxBackoffMs: 800, random: () => 1, logger: { warn: (message) => warnings.push(message), info: (message) => recoveries.push(message) } });
  try {
    await flush();
    assert.equal(calls, 1);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /EAI_AGAIN/);
    t.mock.timers.tick(199); await flush(); assert.equal(calls, 1);
    t.mock.timers.tick(1); await flush(); assert.equal(calls, 2);
    assert.equal(warnings.length, 1);
    t.mock.timers.tick(399); await flush(); assert.equal(calls, 2);
    t.mock.timers.tick(1); await flush(); assert.equal(calls, 3);
    assert.equal(recoveries.length, 1);
    t.mock.timers.tick(100); await flush(); assert.equal(calls, 4);
  } finally { worker.stop(); }
});

test("slow cleanup cannot overlap and shutdown aborts it without rescheduling", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  let aborted = false;
  const worker = startCleanupWorker((signal) => new Promise((_resolve, reject) => {
    calls++;
    signal.addEventListener("abort", () => { aborted = true; reject(signal.reason); }, { once: true });
  }), { intervalMs: 100, runTimeoutMs: 10_000 });
  t.mock.timers.tick(500); await flush();
  assert.equal(calls, 1);
  worker.stop(); await flush();
  assert.equal(aborted, true);
  t.mock.timers.tick(100_000); await flush();
  assert.equal(calls, 1);
});

test("a timed-out cleanup is aborted and retried after the backoff", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const warnings: string[] = [];
  const worker = startCleanupWorker((signal) => new Promise((_resolve, reject) => {
    calls++;
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }), { intervalMs: 100, runTimeoutMs: 20, random: () => 1, logger: { warn: (message) => warnings.push(message), info() {} } });
  try {
    t.mock.timers.tick(20); await flush();
    assert.match(warnings[0], /CLEANUP_TIMEOUT/);
    t.mock.timers.tick(199); await flush(); assert.equal(calls, 1);
    t.mock.timers.tick(1); await flush(); assert.equal(calls, 2);
  } finally { worker.stop(); await flush(); }
});

test("repeated outages never exceed the configured retry cap", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const worker = startCleanupWorker(async () => { calls++; throw new Error("offline"); }, {
    intervalMs: 100, maxBackoffMs: 400, random: () => 1, logger: { warn() {}, info() {} },
  });
  try {
    await flush();
    t.mock.timers.tick(200); await flush(); assert.equal(calls, 2);
    t.mock.timers.tick(400); await flush(); assert.equal(calls, 3);
    t.mock.timers.tick(400); await flush(); assert.equal(calls, 4);
  } finally { worker.stop(); }
});
