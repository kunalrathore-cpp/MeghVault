import { createHash } from "node:crypto";
import mongoose from "mongoose";
import type { Store } from "express-rate-limit";

export function privateLimitKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Atomic fixed windows shared by API instances; TTL is cleanup, never enforcement. */
export class MongoRateLimitStore implements Store {
  readonly prefix: string;
  readonly localKeys = false;
  constructor(readonly scope: string, readonly windowMs: number) { this.prefix = `${scope}:`; }
  private collection() {
    if (!mongoose.connection.db) throw Object.assign(new Error("Rate limit service unavailable."), { status: 503 });
    return mongoose.connection.db.collection<{ _id: string; count: number; expiresAt: Date }>("api_rate_limits");
  }
  private window(key: string) {
    const reset = (Math.floor(Date.now() / this.windowMs) + 1) * this.windowMs;
    return { id: `${this.prefix}${privateLimitKey(key)}:${reset}`, reset };
  }
  async increment(key: string) {
    const { id, reset } = this.window(key);
    const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(reset + this.windowMs) } };
    try {
      let result;
      try { result = await this.collection().findOneAndUpdate({ _id: id }, update, { upsert: true, returnDocument: "after", maxTimeMS: 2000, timeoutMS: 2500 }); }
      catch (error) {
        if (error.code !== 11000) throw error;
        result = await this.collection().findOneAndUpdate({ _id: id }, update, { returnDocument: "after", maxTimeMS: 2000, timeoutMS: 2500 });
      }
      if (!result) throw new Error("Counter unavailable");
      return { totalHits: result.count, resetTime: new Date(reset) };
    } catch { throw Object.assign(new Error("Rate limit service unavailable."), { status: 503 }); }
  }
  async decrement(key: string) {
    await this.collection().updateOne({ _id: this.window(key).id, count: { $gt: 0 } }, { $inc: { count: -1 } }, { maxTimeMS: 2000, timeoutMS: 2500 });
  }
  async resetKey(key: string) { await this.collection().deleteOne({ _id: this.window(key).id }, { maxTimeMS: 2000, timeoutMS: 2500 }); }
}
