import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createR2MetricsReader, CloudflareAnalyticsError } from "../../../services/cloudflareAnalytics.service.js";

function config(t: TestContext) {
  const settings = { CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), R2_BUCKET_NAME: "test-bucket", CLOUDFLARE_ANALYTICS_API_TOKEN: "private-token" };
  const before = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
  Object.assign(process.env, settings);
  t.after(() => { for (const [key, value] of Object.entries(before)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
}
function payload(size = 100) {
  return { data: { viewer: { accounts: [{ r2StorageAdaptiveGroups: [{ max: { payloadSize: size, metadataSize: 10, objectCount: 2, uploadCount: 1 }, dimensions: { datetime: "2026-11-30T00:00:00Z" } }] }] } } };
}
test("queries only configured scope, coalesces requests and returns safe total bytes", async (t) => {
  config(t); let calls = 0;
  const read = createR2MetricsReader((async (url, options) => {
    calls++;
    assert.equal(url, "https://api.cloudflare.com/client/v4/graphql");
    const body = JSON.parse(options.body as string);
    assert.equal(body.variables.account, "a".repeat(32)); assert.equal(body.variables.bucket, "test-bucket");
    assert.match(body.query, /limit: 1/); assert.match(body.query, /datetime_DESC/);
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json(payload());
  }) as typeof fetch);
  const results = await Promise.all([read(), read(), read()]);
  assert.equal(calls, 1);
  assert.equal(results[0].totalInBytes, "110"); assert.equal(results[0].objectCount, 2);
  assert.equal(JSON.stringify(results).includes("private-token"), false);
  await read(); assert.equal(calls, 1);
});
test("refreshes after five minutes, retains stale data on failure and backs off", async (t) => {
  config(t); let now = Date.parse("2026-11-30T00:00:00Z"); let calls = 0; let failure = false;
  const read = createR2MetricsReader((async () => { calls++; if (failure) throw new Error("Network"); return Response.json(payload()); }) as typeof fetch, () => now);
  await read(); now += 5 * 60_000; failure = true;
  const stale = await read(); assert.equal(stale.stale, true); assert.equal(stale.totalInBytes, "110");
  await read(); assert.equal(calls, 2);
  now += 60_001; failure = false;
  assert.equal((await read()).stale, false); assert.equal(calls, 3);
  now += 24 * 3600000 + 1; failure = true;
  await assert.rejects(read(), CloudflareAnalyticsError);
});
test("empty, rejected or malformed analytics never become a false zero", async (t) => {
  config(t);
  const responses = [{ errors: [{ message: "secret provider details" }] }, { data: { viewer: { accounts: [] } } }, payload(-1), payload(Number.MAX_SAFE_INTEGER + 1)];
  for (const body of responses) {
    const read = createR2MetricsReader((async () => Response.json(body)) as typeof fetch);
    await assert.rejects(read(), (error: Error) => error instanceof CloudflareAnalyticsError && !error.message.includes("secret provider details"));
  }
  const zero = payload(0); zero.data.viewer.accounts[0].r2StorageAdaptiveGroups[0].max.metadataSize = 0;
  const readZero = createR2MetricsReader((async () => Response.json(zero)) as typeof fetch);
  assert.equal((await readZero()).totalInBytes, "0");
});
test("missing config makes no upstream request; changing configured bucket drops cached data", async (t) => {
  config(t); let calls = 0;
  const read = createR2MetricsReader((async () => { calls++; return Response.json(payload()); }) as typeof fetch);
  delete process.env.CLOUDFLARE_ANALYTICS_API_TOKEN;
  await assert.rejects(read(), CloudflareAnalyticsError); assert.equal(calls, 0);
  process.env.CLOUDFLARE_ANALYTICS_API_TOKEN = "private-token";
  await read(); process.env.R2_BUCKET_NAME = "different-bucket"; await read(); assert.equal(calls, 2);
});
