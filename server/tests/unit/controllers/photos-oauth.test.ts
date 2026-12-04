import assert from "node:assert/strict";
import { test } from "node:test";
import { callbackHandler } from "../../../controller/integrations/google-photos/googlePhotos.controller.js";
import { OAUTH_STATE_COOKIE_NAME } from "../../../utils/cookie.util.js";

test("Photos rejects unsigned and cross-flow OAuth state before exchanging credentials", async () => {
  const userId = "012345678901234567890123";
  for (const signedCookies of [{}, {
    [OAUTH_STATE_COOKIE_NAME]: { state: "nonce", payload: { action: "google-drive-import", userId } },
  }]) {
    let html = "";
    const req: any = { query: { code: "must-not-be-exchanged", state: "nonce." + Buffer.from(JSON.stringify({ userId })).toString("base64url") }, signedCookies };
    const res: any = { clearCookie() {}, setHeader() {}, status() { return this; }, send(value: string) { html = value; } };
    await callbackHandler(req, res);
    assert.ok(html.includes("Security validation failed"));
    assert.ok(!html.includes("GOOGLE_PHOTOS_CONNECTED"));
  }
});
