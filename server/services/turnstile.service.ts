import { getAllowedOrigins } from "../utils/origin.util.js";
import { createHash } from "node:crypto";
import mongoose from "mongoose";

export class TurnstileError extends Error { readonly status = 400; readonly code = "BOT_VERIFICATION_REQUIRED"; }
export async function verifyTurnstile(token: unknown) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  const enabled = Boolean(secret) || process.env.TURNSTILE_REQUIRED === "true";
  if (!enabled) return;
  if (!secret) throw new TurnstileError("Security verification is not configured. Please contact support.");
  if (typeof token !== "string" || !token || token.length > 2048) throw new TurnstileError("Complete the security check and try again.");
  let payload;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret, response: token }), signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("Verification unavailable");
    payload = await response.json();
  } catch { throw new TurnstileError("The security check could not be verified. Please try again."); }
  const hosts = new Set([...getAllowedOrigins()].map((origin) => new URL(origin).hostname));
  if (payload.success !== true || payload.action !== "auth-otp" || !hosts.has(payload.hostname)) throw new TurnstileError("The security check expired or failed. Please try again.");
  try {
    await mongoose.connection.db!.collection<{ _id: string; expiresAt: Date }>("turnstile_redemptions").insertOne({ _id: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 10 * 60_000) });
  } catch (error) {
    if (error.code === 11000) throw new TurnstileError("This security check has already been used. Complete a new check.");
    throw new TurnstileError("The security check could not be recorded. Please try again.");
  }
}
