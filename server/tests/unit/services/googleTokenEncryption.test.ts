import assert from "node:assert/strict";
import { test } from "node:test";
import { OAuth2Client } from "google-auth-library";
import User from "../../../models/user.model.js";
import { encryptToken, decryptToken } from "../../../services/encryption.service.js";
import { readGoogleAccessToken, persistGoogleTokenUpdate, trackGoogleTokenUpdates, migrateGoogleAccessTokens } from "../../../services/googleTokenStorage.service.js";

test("Google token storage protects new, refreshed and legacy credentials", async t => {
  const saved = process.env.TOKEN_ENCRYPTION_SECRET;
  process.env.TOKEN_ENCRYPTION_SECRET = "unit-test-encryption-key-not-production";
  t.after(() => { if (saved === undefined) delete process.env.TOKEN_ENCRYPTION_SECRET; else process.env.TOKEN_ENCRYPTION_SECRET = saved; });
  const calls: any[] = [];
  const update = t.mock.method(User, "updateOne", async (filter, operation) => {
    calls.push({ filter, operation });
    return { matchedCount: 1 } as any;
  });

  for (const provider of ["googleDrive", "googlePhotos"] as const) {
    await persistGoogleTokenUpdate("user-id", provider, { access_token: "fresh-access", refresh_token: "fresh-refresh", expiry_date: 123 });
    const { filter, operation } = calls.at(-1);
    assert.equal(filter[`integrations.${provider}.connected`], true);
    const fields = operation.$set;
    assert.notEqual(fields[`integrations.${provider}.accessToken`], "fresh-access");
    assert.equal(decryptToken(fields[`integrations.${provider}.accessToken`]), "fresh-access");
    assert.equal(decryptToken(fields[`integrations.${provider}.refreshToken`]), "fresh-refresh");

    await persistGoogleTokenUpdate("user-id", provider, { expiry_date: 456 });
    assert.deepEqual(calls.at(-1).operation.$set, { [`integrations.${provider}.expiryDate`]: 456 });

    const cipher = encryptToken("encrypted-access");
    const before = calls.length;
    assert.equal(await readGoogleAccessToken("user-id", provider, cipher), "encrypted-access");
    assert.equal(calls.length, before, "Existing ciphertext is not re-encrypted");
    assert.equal(await readGoogleAccessToken("user-id", provider, null), null);
    assert.equal(await readGoogleAccessToken("user-id", provider, "legacy-access"), "legacy-access");
    assert.equal(calls.at(-1).filter[`integrations.${provider}.accessToken`], "legacy-access");
    assert.equal(decryptToken(calls.at(-1).operation.$set[`integrations.${provider}.accessToken`]), "legacy-access");

    update.mock.mockImplementationOnce(async () => ({ matchedCount: 0 }) as any);
    await assert.rejects(readGoogleAccessToken("user-id", provider, "concurrently-changed"), /credentials changed/);
    await assert.rejects(readGoogleAccessToken("user-id", provider, "invalid:cipher:text"), /decrypt/);
  }

  const client = new OAuth2Client();
  const flush = trackGoogleTokenUpdates(client, "user-id", "googleDrive");
  client.emit("tokens", { access_token: "rotated-access", expiry_date: 789 });
  await flush();
  assert.equal(decryptToken(calls.at(-1).operation.$set["integrations.googleDrive.accessToken"]), "rotated-access");

  const consoleError = t.mock.method(console, "error", () => {});
  update.mock.mockImplementationOnce(async () => { throw new Error("private-driver-details"); });
  client.emit("tokens", { access_token: "must-not-be-logged" });
  await assert.rejects(flush(), /Could not persist/);
  assert.equal(JSON.stringify(consoleError.mock.calls).includes("must-not-be-logged"), false);
  assert.equal(JSON.stringify(consoleError.mock.calls).includes("private-driver-details"), false);
});

test("Drive and Photos save, load and refresh use encrypted storage end to end", async t => {
  const keys = ["TOKEN_ENCRYPTION_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const;
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, { TOKEN_ENCRYPTION_SECRET: "test-only-encryption-key", GOOGLE_CLIENT_ID: "test.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "test-only-client-secret" });
  t.after(() => { for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } });
  const drive = await import("../../../services/integrations/google-drive/googleDriveAuth.service.js");
  const photos = await import("../../../services/integrations/google-photos/googlePhotosAuth.service.js");
  for (const [provider, save, load] of [
    ["googleDrive", drive.saveUserDriveCredentials, drive.getAuthenticatedDriveClient],
    ["googlePhotos", photos.saveUserPhotosCredentials, photos.getAuthenticatedPhotosClient],
  ] as const) {
    const state: any = { connected: true };
    const update = t.mock.method(User, "updateOne", async (_filter, operation: any) => {
      for (const [field, value] of Object.entries(operation.$set)) state[field.split(".").at(-1)!] = value;
      return { matchedCount: 1 } as any;
    });
    const find = t.mock.method(User, "findById", () => ({ lean: async () => ({ integrations: { [provider]: state } }) }) as any);
    await save("user-id", { tokens: { access_token: "access", refresh_token: "refresh", expiry_date: Date.now() + 3600000 }, email: "test@example.test" });
    assert.equal(decryptToken(state.accessToken), "access");
    assert.equal(decryptToken(state.refreshToken), "refresh");
    const getAccess = t.mock.method(OAuth2Client.prototype, "getAccessToken", async function (this: OAuth2Client) {
      assert.equal(this.credentials.access_token, "access");
      assert.equal(this.credentials.refresh_token, "refresh");
      this.emit("tokens", { access_token: "renewed", expiry_date: Date.now() + 3600000 });
      return { token: "renewed" };
    });
    const result = await load("user-id");
    assert.equal(result.accessToken, "renewed");
    assert.equal(decryptToken(state.accessToken), "renewed");
    assert.equal(result.client.credentials.access_token, "access");
    getAccess.mock.restore(); update.mock.restore(); find.mock.restore();
  }
});

test("bulk migration is read-only by default, conditional, and repeatable", async t => {
  const previous = process.env.TOKEN_ENCRYPTION_SECRET;
  process.env.TOKEN_ENCRYPTION_SECRET = "migration-unit-test-key";
  t.after(() => { if (previous === undefined) delete process.env.TOKEN_ENCRYPTION_SECRET; else process.env.TOKEN_ENCRYPTION_SECRET = previous; });
  const originalCipher = encryptToken("already-encrypted");
  const user = { _id: "user-id", integrations: { googleDrive: { accessToken: "legacy" }, googlePhotos: { accessToken: originalCipher } } };
  let writes = 0;
  const users: any = {
    find: () => (async function* () { yield user; })(),
    updateOne: async (filter, operation) => {
      writes++;
      assert.equal(filter._id, user._id);
      assert.equal(filter["integrations.googleDrive.accessToken"], "legacy");
      user.integrations.googleDrive.accessToken = operation.$set["integrations.googleDrive.accessToken"];
      return { matchedCount: 1 };
    },
  };
  assert.deepEqual(await migrateGoogleAccessTokens(users), { plaintext: 1, encrypted: 1, migrated: 0, changedConcurrently: 0, invalid: 0 });
  assert.equal(writes, 0);
  assert.equal((await migrateGoogleAccessTokens(users, true)).migrated, 1);
  assert.equal(decryptToken(user.integrations.googleDrive.accessToken), "legacy");
  assert.equal(user.integrations.googlePhotos.accessToken, originalCipher);
  assert.deepEqual(await migrateGoogleAccessTokens(users, true), { plaintext: 0, encrypted: 2, migrated: 0, changedConcurrently: 0, invalid: 0 });
  assert.equal(writes, 1);
});
