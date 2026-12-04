import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";
import User from "../../../models/user.model.js";
import { assertAllowedEmail, EmailPolicyError } from "../../../services/emailPolicy.service.js";
import { findOrCreateUser } from "../../../services/auth.service.js";
import { consumeSignupSlot, signupNetworkKey, SignupLimitError } from "../../../services/signupAbuse.service.js";
import { verifyTurnstile } from "../../../services/turnstile.service.js";
import { generateOTP } from "../../../controller/otp.controller.js";
import { requireAllowedNewEmail } from "../../../middlewares/emailPolicy.middleware.js";

test("domain policy blocks disposable domains and label-boundary subdomains, not substrings", (t) => {
  const oldAllow = process.env.EMAIL_DOMAIN_ALLOWLIST; const oldDeny = process.env.EMAIL_DOMAIN_BLOCKLIST;
  process.env.EMAIL_DOMAIN_ALLOWLIST = ""; process.env.EMAIL_DOMAIN_BLOCKLIST = "blocked.example";
  t.after(() => { if (oldAllow === undefined) delete process.env.EMAIL_DOMAIN_ALLOWLIST; else process.env.EMAIL_DOMAIN_ALLOWLIST = oldAllow; if (oldDeny === undefined) delete process.env.EMAIL_DOMAIN_BLOCKLIST; else process.env.EMAIL_DOMAIN_BLOCKLIST = oldDeny; });
  for (const email of ["user@mailinator.com", "user@sub.mailinator.com", "user@BLOCKED.example", "user@sub.blocked.example"]) assert.throws(() => assertAllowedEmail(email), EmailPolicyError);
  for (const email of ["user@gmail.com", "user+project@gmail.com", "student@university.edu", "user@notblocked.example", "user@mailinator.com.example.org"]) assert.doesNotThrow(() => assertAllowedEmail(email));
  for (const email of ["abc", "a@@gmail.com", "a@gmail.com.", "a@localhost"]) assert.throws(() => assertAllowedEmail(email), EmailPolicyError);
  process.env.EMAIL_DOMAIN_ALLOWLIST = "mailinator.com";
  assert.doesNotThrow(() => assertAllowedEmail("user@sub.mailinator.com"));
});
test("existing accounts remain signable while new disposable signup fails before transaction", async (t) => {
  const saved = { email: "user@mailinator.com", authProvider: { emailAuth: true } };
  t.mock.method(User, "findOne", async () => saved as any);
  assert.equal(await findOrCreateUser({ email: saved.email, authProvider: { emailAuth: true } }), saved);
  t.mock.method(User, "findOne", async () => null);
  await assert.rejects(findOrCreateUser({ email: saved.email, signupNetwork: "network" }), EmailPolicyError);
});
test("model validation blocks new disposable identities but allows unchanged existing email", async () => {
  const user = new User({ email: "user@mailinator.com", rootDirId: new mongoose.Types.ObjectId(), authProvider: { emailAuth: true } });
  await assert.rejects(user.validate(), /Temporary email/);
  user.isNew = false; user.unmarkModified("email");
  await user.validate();
});
test("signup counters use the creation transaction and do not store raw IPs", async (t) => {
  const previousSecret = process.env.SIGNUP_RATE_LIMIT_SECRET; const previousCap = process.env.SIGNUPS_PER_NETWORK_PER_DAY;
  process.env.SIGNUP_RATE_LIMIT_SECRET = "test-secret"; process.env.SIGNUPS_PER_NETWORK_PER_DAY = "2";
  const descriptor = Object.getOwnPropertyDescriptor(mongoose.connection, "db");
  let count = 0; const session = {} as any;
  const key = signupNetworkKey("192.0.2.1"); assert.match(key, /^[a-f0-9]{64}$/); assert.equal(key.includes("192.0.2.1"), false);
  assert.equal(signupNetworkKey("2001:db8:1:2::1"), signupNetworkKey("2001:db8:1:2::2"));
  Object.defineProperty(mongoose.connection, "db", { configurable: true, value: { collection: () => ({ updateOne: async (filter, update, options) => { assert.equal(options.session, session); assert.ok(filter._id.startsWith(key)); if (update.$setOnInsert) return {}; if (count >= filter.count.$lt) return { matchedCount: 0 }; count++; return { matchedCount: 1 }; } }) } });
  t.after(() => { if (descriptor) Object.defineProperty(mongoose.connection, "db", descriptor); else Reflect.deleteProperty(mongoose.connection, "db"); if (previousSecret === undefined) delete process.env.SIGNUP_RATE_LIMIT_SECRET; else process.env.SIGNUP_RATE_LIMIT_SECRET = previousSecret; if (previousCap === undefined) delete process.env.SIGNUPS_PER_NETWORK_PER_DAY; else process.env.SIGNUPS_PER_NETWORK_PER_DAY = previousCap; });
  await consumeSignupSlot(key, session); await consumeSignupSlot(key, session);
  await assert.rejects(consumeSignupSlot(key, session), SignupLimitError);
});
test("Turnstile rejects missing configuration, bad tokens, wrong action/hostname, and replay", async (t) => {
  const previous = { secret: process.env.TURNSTILE_SECRET_KEY, required: process.env.TURNSTILE_REQUIRED, url: process.env.CLIENT_URL, origins: process.env.CORS_ORIGINS };
  const descriptor = Object.getOwnPropertyDescriptor(mongoose.connection, "db");
  t.after(() => { for (const [key, value] of [["TURNSTILE_SECRET_KEY", previous.secret], ["TURNSTILE_REQUIRED", previous.required], ["CLIENT_URL", previous.url], ["CORS_ORIGINS", previous.origins]]) { if (value === undefined) delete process.env[key!]; else process.env[key!] = value; } if (descriptor) Object.defineProperty(mongoose.connection, "db", descriptor); else Reflect.deleteProperty(mongoose.connection, "db"); });
  process.env.TURNSTILE_REQUIRED = "true"; delete process.env.TURNSTILE_SECRET_KEY;
  await assert.rejects(verifyTurnstile("token"), /not configured/);
  process.env.TURNSTILE_SECRET_KEY = "test-secret"; process.env.CLIENT_URL = "https://meghvault.example"; process.env.CORS_ORIGINS = "";
  await assert.rejects(verifyTurnstile(""), /Complete/);
  let result = { success: false, action: "auth-otp", hostname: "meghvault.example" };
  t.mock.method(globalThis, "fetch", async (_url, options) => { assert.equal(options!.method, "POST"); return { ok: true, json: async () => result } as any; });
  await assert.rejects(verifyTurnstile("token"), /expired or failed/);
  result = { ...result, success: true, hostname: "evil.example" };
  await assert.rejects(verifyTurnstile("token"), /expired or failed/);
  result = { ...result, hostname: "meghvault.example", action: "other" };
  await assert.rejects(verifyTurnstile("token"), /expired or failed/);
  result.action = "auth-otp"; const seen = new Set<string>();
  Object.defineProperty(mongoose.connection, "db", { configurable: true, value: { collection: () => ({ insertOne: async (entry) => { assert.match(entry._id, /^[a-f0-9]{64}$/); if (seen.has(entry._id)) throw Object.assign(new Error(), { code: 11000 }); seen.add(entry._id); } }) } });
  await verifyTurnstile("token"); await assert.rejects(verifyTurnstile("token"), /already been used/);
});
test("disposable emails fail OTP delivery before a code or outbound message is created", async (t) => {
  const previous = process.env.TURNSTILE_SECRET_KEY; const required = process.env.TURNSTILE_REQUIRED;
  delete process.env.TURNSTILE_SECRET_KEY; process.env.TURNSTILE_REQUIRED = "false";
  t.after(() => { if (previous === undefined) delete process.env.TURNSTILE_SECRET_KEY; else process.env.TURNSTILE_SECRET_KEY = previous; if (required === undefined) delete process.env.TURNSTILE_REQUIRED; else process.env.TURNSTILE_REQUIRED = required; });
  t.mock.method(User, "exists", async () => null);
  const res = { statusCode: 200, payload: null as any, status(code) { this.statusCode = code; return this; }, json(body) { this.payload = body; return this; } };
  await generateOTP({ body: { email: "user@mailinator.com" } }, res);
  assert.equal(res.statusCode, 400); assert.equal(res.payload.code, "EMAIL_DOMAIN_NOT_ALLOWED");
});
test("email-change policy rejects blocked new addresses before entering the change handler", () => {
  const res = { statusCode: 200, payload: null as any, status(code) { this.statusCode = code; return this; }, json(body) { this.payload = body; return this; } };
  requireAllowedNewEmail({ body: { newEmail: "user@mailinator.com" } } as any, res as any, () => assert.fail("Blocked email must not enter handler"));
  assert.equal(res.statusCode, 400); assert.equal(res.payload.code, "EMAIL_DOMAIN_NOT_ALLOWED");
});
test("GitHub email verification rejects unverified/public/synthesized fallbacks", async (t) => {
  const previousId = process.env.GITHUB_CLIENT_ID; const previousSecret = process.env.GITHUB_CLIENT_SECRET;
  process.env.GITHUB_CLIENT_ID = "test-client"; process.env.GITHUB_CLIENT_SECRET = "test-secret";
  t.after(() => { if (previousId === undefined) delete process.env.GITHUB_CLIENT_ID; else process.env.GITHUB_CLIENT_ID = previousId; if (previousSecret === undefined) delete process.env.GITHUB_CLIENT_SECRET; else process.env.GITHUB_CLIENT_SECRET = previousSecret; });
  const { verifyGithubAuthCode } = await import("../../../services/integrations/github/githubAuth.service.js");
  let emails = [{ email: "user@example.org", primary: true, verified: false }];
  t.mock.method(globalThis, "fetch", async (url) => ({ ok: true, json: async () => String(url).includes("access_token") ? { access_token: "test-token" } : String(url).endsWith("/user/emails") ? emails : { id: 123, login: "test-user", email: "public@example.org" } }) as any);
  await assert.rejects(verifyGithubAuthCode("code"), /verified email/);
  emails = []; await assert.rejects(verifyGithubAuthCode("code"), /verified email/);
  emails = [{ email: "user@example.org", primary: true, verified: true }];
  assert.equal((await verifyGithubAuthCode("code")).email, "user@example.org");
});
