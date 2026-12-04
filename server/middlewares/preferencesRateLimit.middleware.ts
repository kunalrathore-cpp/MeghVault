import type { RequestHandler } from "express";
import mongoose from "mongoose";

export const PREFERENCE_WRITES_PER_MINUTE = 30;

/** Shared across API instances and sessions, with expiring fixed-window counters. */
export const preferencesWriteLimiter: RequestHandler = async (req, res, next) => {
  try {
    const now = Date.now();
    const window = Math.floor(now / 60_000);
    const resetAt = (window + 1) * 60_000;
    const counters = mongoose.connection.db!.collection<{ _id: string; count: number; expiresAt: Date }>("preference_rate_limits");
    const filter = { _id: `${req.foundUser._id}:${window}` };
    const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(resetAt + 60_000) } };
    let counter;
    try { counter = await counters.findOneAndUpdate(filter, update, { upsert: true, returnDocument: "after" }); }
    catch (error) {
      // Two instances may race to create the first window counter.
      if (error.code !== 11000) throw error;
      counter = await counters.findOneAndUpdate(filter, update, { returnDocument: "after" });
    }
    if (!counter) throw new Error("Preference rate limit counter unavailable.");
    const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1000));
    res.set({ "RateLimit-Limit": String(PREFERENCE_WRITES_PER_MINUTE), "RateLimit-Remaining": String(Math.max(0, PREFERENCE_WRITES_PER_MINUTE - counter.count)), "RateLimit-Reset": String(retryAfter) });
    if (counter.count > PREFERENCE_WRITES_PER_MINUTE) {
      res.set("Retry-After", String(retryAfter)).status(429).json({ error: "Preference save limit reached. Your changes will retry shortly.", retryAfter });
      return;
    }
    next();
  } catch (error) { next(error); }
};
