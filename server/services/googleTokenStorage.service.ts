import type { Credentials, OAuth2Client } from "google-auth-library";
import User from "../models/user.model.js";
import { encryptToken, decryptToken } from "./encryption.service.js";
import { safeLogError } from "../utils/safeLogError.util.js";
import type { mongo } from "mongoose";

export type GoogleIntegration = "googleDrive" | "googlePhotos";

export async function migrateGoogleAccessTokens(users: Pick<mongo.Collection, "find" | "updateOne">, apply = false) {
  decryptToken(encryptToken("encryption-configuration-check"));
  const counts = { plaintext: 0, encrypted: 0, migrated: 0, changedConcurrently: 0, invalid: 0 };
  const cursor = users.find({}, { projection: {
    "integrations.googleDrive.accessToken": 1,
    "integrations.googlePhotos.accessToken": 1,
  } });
  for await (const user of cursor) {
    for (const provider of ["googleDrive", "googlePhotos"]) {
      const stored = user.integrations?.[provider]?.accessToken;
      if (stored == null || stored === "") continue;
      if (typeof stored !== "string") { counts.invalid++; continue; }
      if (stored.includes(":")) {
        try { decryptToken(stored); counts.encrypted++; }
        catch { counts.invalid++; }
        continue;
      }
      counts.plaintext++;
      if (apply) {
        const field = `integrations.${provider}.accessToken`;
        const result = await users.updateOne({ _id: user._id, [field]: stored }, { $set: { [field]: encryptToken(stored) } });
        if (result.matchedCount) counts.migrated++;
        else counts.changedConcurrently++;
      }
    }
  }
  return counts;
}

/** Legacy Google access tokens have no colon. Ciphertext must always authenticate. */
export async function readGoogleAccessToken(userId: unknown, provider: GoogleIntegration, stored: string | null) {
  if (!stored) return null;
  if (stored.includes(":")) return decryptToken(stored);
  const field = `integrations.${provider}.accessToken`;
  const result = await User.updateOne(
    { _id: userId, [field]: stored },
    { $set: { [field]: encryptToken(stored) } }
  );
  if (!result.matchedCount) throw new Error("Integration credentials changed. Please retry.");
  return stored;
}

export async function persistGoogleTokenUpdate(userId: unknown, provider: GoogleIntegration, tokens: Credentials) {
  const updates: Record<string, string | number> = {};
  if (tokens.access_token) updates[`integrations.${provider}.accessToken`] = encryptToken(tokens.access_token);
  if (tokens.refresh_token) updates[`integrations.${provider}.refreshToken`] = encryptToken(tokens.refresh_token);
  if (tokens.expiry_date != null) updates[`integrations.${provider}.expiryDate`] = tokens.expiry_date;
  if (!Object.keys(updates).length) return;
  // A token refresh must never recreate credentials after a concurrent disconnect.
  await User.updateOne({ _id: userId, [`integrations.${provider}.connected`]: true }, { $set: updates });
}

/** EventEmitter does not await async listeners. Queue writes and expose an awaited flush. */
export function trackGoogleTokenUpdates(client: OAuth2Client, userId: unknown, provider: GoogleIntegration) {
  let pending = Promise.resolve();
  let failure: unknown;
  client.on("tokens", (tokens: Credentials) => {
    pending = pending.then(() => persistGoogleTokenUpdate(userId, provider, tokens)).catch(error => {
      failure = error;
      console.error("Google token persistence failed:", safeLogError(error));
    });
  });
  return async () => {
    await pending;
    if (failure) throw new Error("Could not persist integration credentials. Please retry.");
  };
}
