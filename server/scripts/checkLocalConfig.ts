import "dotenv/config";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import mongoose from "mongoose";

const origin = "http://localhost:3000";
const client = parseEnv(readFileSync(new URL("../../client/.env", import.meta.url), "utf8"));
let failed = false;

function check(name: string, ok: boolean) {
  console.log(`${ok ? "OK" : "CHECK"}: ${name}`);
  failed ||= !ok;
}

const expected = {
  NODE_ENV: "development",
  HOST: "127.0.0.1",
  PORT: "4000",
  CLIENT_URL: origin,
  COOKIE_SECURE: "false",
  COOKIE_SAME_SITE: "lax",
  TRUST_PROXY_CIDRS: "loopback",
  GOOGLE_REDIRECT_URI: `${origin}/api/auth/google/callback`,
  GOOGLE_DRIVE_REDIRECT_URI: `${origin}/api/google-drive/callback`,
  GOOGLE_PHOTOS_REDIRECT_URI: `${origin}/api/google-photos/callback`,
  GITHUB_REDIRECT_URI: `${origin}/api/auth/github/callback`,
};

console.log("Local configuration (secret values are never printed)");
for (const [key, value] of Object.entries(expected)) check(key, process.env[key]?.trim() === value);
check("VITE_API_BASE_URL uses /api", client.VITE_API_BASE_URL?.trim() === "/api");
for (const provider of ["GOOGLE", "GITHUB"]) {
  const override = client[`VITE_${provider}_OAUTH_URL`]?.trim();
  check(`${provider} OAuth starts on the frontend origin`, !override || override === `/api/auth/${provider.toLowerCase()}`);
}
for (const key of ["MY_SECERT_KEY", "TOKEN_ENCRYPTION_SECRET"]) {
  const value = process.env[key] || "";
  check(`${key} is configured`, value.length >= 32 && !/^(your_|replace|change_me|<)/i.test(value));
}

let localDatabase = false;
try {
  const uri = new URL(process.env.MONGO_URI || "");
  localDatabase = uri.protocol === "mongodb:" && ["localhost", "127.0.0.1", "[::1]"].includes(uri.hostname);
  check("MongoDB URI targets a local replica set", localDatabase && !!uri.searchParams.get("replicaSet"));
} catch { check("MongoDB URI targets a local replica set", false); }

const turnstileSecret = Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
check("Turnstile browser/server keys match their enabled state",
  turnstileSecret === Boolean(client.VITE_TURNSTILE_SITE_KEY?.trim()) &&
  (process.env.TURNSTILE_REQUIRED !== "true" || turnstileSecret));
check("Local media uses backend streaming", !process.env.MEDIA_GATEWAY_SECRET?.trim());

for (const [name, keys] of Object.entries({
  "Google OAuth": ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  "GitHub OAuth": ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
  "Resend email": ["RESEND_KEY"],
  "R2 storage": ["R2_ENDPOINT", "R2_BUCKET_NAME", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"],
})) console.log(`INFO: ${name} ${keys.every(key => Boolean(process.env[key]?.trim())) ? "keys configured" : "keys missing"}; provider-side settings require separate verification`);

if (process.argv.includes("--db")) {
  if (!localDatabase) check("MongoDB connection skipped: URI is not local", false);
  else {
    try {
      await mongoose.connect(process.env.MONGO_URI!, { serverSelectionTimeoutMS: 5000 });
      const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
      check("MongoDB replica set has a writable primary", !!hello.setName && hello.isWritablePrimary === true);
    } catch { check("MongoDB connection", false); }
    finally { await mongoose.disconnect(); }
  }
}

if (process.argv.includes("--http")) {
  try {
    const page = await fetch(`${origin}/auth`, { signal: AbortSignal.timeout(5000) });
    check("Frontend responds", page.status === 200);
    await page.body?.cancel();
    const session = await fetch(`${origin}/api/user/session`, { signal: AbortSignal.timeout(5000) });
    check("Same-origin API proxy returns guest 401 JSON", session.status === 401 && !!session.headers.get("content-type")?.includes("application/json"));
    await session.body?.cancel();
  } catch { check("Frontend/API connection (start both servers first)", false); }
}

console.log(failed ? "Local checks need attention." : "Local checks passed.");
process.exitCode = failed ? 1 : 0;
