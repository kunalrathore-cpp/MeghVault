import assert from "node:assert/strict";
import { test } from "node:test";
import { emailSchema, getEmailError, verificationCodeSchema } from "../../../lib/validation/auth";
import { authenticateWithEmailCode, AuthApiError, sendEmailVerificationCode } from "../../../lib/api/auth";
import { DEFAULT_PREFERENCES, preferencesSchema, preferencePatchSchema } from "../../../lib/preferences";

test("email normalization and OTP validation retain their login rules", () => {
  assert.deepEqual(emailSchema.parse({ email: "  Person+files@EXAMPLE.COM  " }), { email: "person+files@example.com" });
  for (const email of ["", "person", "person@localhost", "a..b@example.com", ".person@example.com", "person@-example.com"]) {
    assert.equal(emailSchema.safeParse({ email }).success, false, email);
    assert.equal(getEmailError(email), "Enter a valid email address.");
  }
  const longEmail = `${"a".repeat(243)}@example.com`;
  assert.equal(longEmail.length, 255);
  assert.equal(getEmailError(longEmail), "Your email address is too long.");
  assert.equal(getEmailError("person@example.com"), null);
  assert.equal(verificationCodeSchema.parse("012345"), "012345");
  for (const code of ["", "12345", "1234567", "12345a", " 123456", 123456, null]) {
    assert.equal(verificationCodeSchema.safeParse(code).success, false);
  }
});

test("saved preferences and partial updates still reject invalid settings", () => {
  assert.deepEqual(preferencesSchema.parse(DEFAULT_PREFERENCES), DEFAULT_PREFERENCES);
  assert.deepEqual(preferencePatchSchema.parse({ glassIntensity: 0, accentEnabled: false }), { glassIntensity: 0, accentEnabled: false });
  assert.equal(preferencePatchSchema.safeParse({ glassIntensity: 100 }).success, true);
  for (const patch of [{ glassIntensity: -1 }, { glassIntensity: 101 }, { glassIntensity: 1.5 }, { glassIntensity: Infinity }, { displayMode: "invalid" }, { accentEnabled: "true" }, { extra: true }]) {
    assert.equal(preferencePatchSchema.safeParse(patch).success, false);
  }
  assert.equal(preferencesSchema.safeParse({ ...DEFAULT_PREFERENCES, extra: true }).success, false);
});

test("auth requests preserve normalized payloads, Turnstile limits and rate-limit errors", async (t) => {
  const previousUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://app.meghvault.cloud/api";
  const requests: RequestInit[] = [];
  const mock = t.mock.method(globalThis, "fetch", async (_input: unknown, init?: RequestInit) => {
    requests.push(init!);
    return new Response(null, { status: 204 });
  });
  try {
    await sendEmailVerificationCode({ email: " Person@EXAMPLE.COM ", turnstileToken: "challenge" });
    assert.equal(requests[0].credentials, "include");
    assert.deepEqual(JSON.parse(String(requests[0].body)), { email: "person@example.com", turnstileToken: "challenge" });
    await authenticateWithEmailCode({ email: " Person@EXAMPLE.COM ", code: "012345" });
    assert.deepEqual(JSON.parse(String(requests[1].body)), { email: "person@example.com", otp: "012345" });
    assert.throws(() => sendEmailVerificationCode({ email: "person@example.com", turnstileToken: "x".repeat(2049) }));
    assert.throws(() => authenticateWithEmailCode({ email: "person@example.com", code: "12345" }));
    assert.equal(requests.length, 2);
    mock.mock.mockImplementation(async () => new Response(JSON.stringify({ error: "Wait before retrying", retryAfter: 2.5, code: "RATE_LIMITED" }), { status: 429 }));
    await assert.rejects(sendEmailVerificationCode({ email: "person@example.com" }), (error: unknown) => {
      assert.ok(error instanceof AuthApiError);
      assert.equal(error.message, "Wait before retrying");
      assert.equal(error.retryAfterSeconds, 3);
      assert.equal(error.code, "RATE_LIMITED");
      return true;
    });
    mock.mock.mockImplementation(async () => new Response(JSON.stringify({ error: "x".repeat(501) }), { status: 400 }));
    await assert.rejects(sendEmailVerificationCode({ email: "person@example.com" }), /We could not send a verification code/);
  } finally {
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = previousUrl;
  }
});
