import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getContentSecurityPolicy,
  getSecurityHeaders,
} from "../../../lib/security-headers";
test("production SPA CSP allows external bundles but no inline/eval scripts or reusable nonces", () => {
  const policy = getContentSecurityPolicy(true);
  const scripts = policy.split("; ").find((s) => s.startsWith("script-src "))!;
  assert.ok(!scripts.includes("unsafe-inline"));
  assert.ok(!scripts.includes("unsafe-eval"));
  assert.ok(!scripts.includes("nonce-"));
  assert.match(scripts, /challenges.cloudflare.com/);
  assert.match(policy, /object-src 'none'/);
  assert.match(policy, /frame-ancestors 'self'/);
  assert.equal(getSecurityHeaders(true).length, 7);
});

test("local preview uses the same-origin API proxy without relaxing production script rules", () => {
  const headers = getSecurityHeaders(true, { localPreview: true });
  const policy = headers.find((header) => header.key === "Content-Security-Policy")!.value;
  const scripts = policy.split("; ").find((directive) => directive.startsWith("script-src "))!;
  const connections = policy.split("; ").find((directive) => directive.startsWith("connect-src "))!;
  assert.equal(connections, "connect-src 'self' https:");
  assert.ok(!policy.includes("http://localhost"));
  assert.ok(!policy.includes("http://127.0.0.1"));
  assert.ok(!connections.split(" ").includes("http:"));
  assert.ok(!policy.includes("upgrade-insecure-requests"));
  assert.ok(!headers.some((header) => header.key === "Strict-Transport-Security"));
  assert.ok(!scripts.includes("unsafe-inline"));
  assert.ok(!scripts.includes("unsafe-eval"));

  const deployed = getContentSecurityPolicy(true);
  assert.ok(deployed.includes("upgrade-insecure-requests"));
  assert.ok(!deployed.includes("http://localhost"));
  assert.ok(!deployed.includes("http://127.0.0.1"));
  assert.ok(getSecurityHeaders(true).some((header) => header.key === "Strict-Transport-Security"));
});
