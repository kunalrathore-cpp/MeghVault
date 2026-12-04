import { createHmac } from "node:crypto";
import { ipKeyGenerator } from "express-rate-limit";
import mongoose from "mongoose";

export class SignupLimitError extends Error {
  readonly status = 429; readonly code = "SIGNUP_LIMIT_REACHED";
  constructor() { super("Too many new accounts have been created from this network today. Try again later."); }
}
export function signupNetworkKey(ip: string) {
  const secret = process.env.SIGNUP_RATE_LIMIT_SECRET || process.env.MY_SECERT_KEY;
  if (!secret) throw new Error("Signup abuse protection secret is not configured.");
  return createHmac("sha256", secret).update(ipKeyGenerator(ip)).digest("hex");
}
/** Included in the account-creation transaction: failed signups do not consume a slot. */
export async function consumeSignupSlot(networkKey: string, session: mongoose.ClientSession) {
  const configured = Number(process.env.SIGNUPS_PER_NETWORK_PER_DAY || "10");
  if (!Number.isSafeInteger(configured) || configured < 1 || configured > 1000) throw new Error("Invalid signup limit configuration.");
  const day = Math.floor(Date.now() / 86400000);
  const collection = mongoose.connection.db!.collection<{ _id: string; count: number; expiresAt: Date }>("signup_rate_limits");
  const id = `${networkKey}:${day}`;
  await collection.updateOne({ _id: id }, { $setOnInsert: { count: 0, expiresAt: new Date((day + 2) * 86400000) } }, { upsert: true, session });
  const result = await collection.updateOne({ _id: id, count: { $lt: configured } }, { $inc: { count: 1 } }, { session });
  if (!result.matchedCount) throw new SignupLimitError();
}
