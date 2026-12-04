import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import User from "../../../models/user.model.js";
import { encryptToken } from "../../../services/encryption.service.js";
import { getGithubCredentials } from "../../../services/integrations/github/githubIntegration.service.js";

test("GitHub credentials decrypt only valid ciphertext and require reconnect for legacy or damaged tokens", async () => {
  const originalFind = User.findById;
  const originalSecret = process.env.TOKEN_ENCRYPTION_SECRET;
  process.env.TOKEN_ENCRYPTION_SECRET = randomBytes(32).toString("hex");
  const plain = "gho_audit_fixture_not_a_real_credential";
  let stored = encryptToken(plain)!;
  assert.notEqual(stored, plain);
  User.findById = (() => ({ select: () => ({ lean: async () => ({ integrations: { github: { connected: true, accessToken: stored } } }) }) })) as any;
  try {
    assert.equal((await getGithubCredentials("123456789012345678901234")).accessToken, plain);
    stored = plain;
    await assert.rejects(getGithubCredentials("123456789012345678901234"), (error: any) => error.status === 401 && /Reconnect/.test(error.message));
    stored = encryptToken(plain)!;
    // Changing the key must never send unreadable ciphertext as a provider token.
    process.env.TOKEN_ENCRYPTION_SECRET = randomBytes(32).toString("hex");
    await assert.rejects(getGithubCredentials("123456789012345678901234"), (error: any) => error.status === 401 && !error.message.includes(plain));
  } finally {
    User.findById = originalFind;
    if (originalSecret === undefined) delete process.env.TOKEN_ENCRYPTION_SECRET;
    else process.env.TOKEN_ENCRYPTION_SECRET = originalSecret;
  }
});
