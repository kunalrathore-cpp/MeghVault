import type { RequestHandler } from "express";
import mongoose from "mongoose";

export const SESSION_MANAGEMENT_ACTIONS_PER_WINDOW = 12;
const WINDOW_MS = 15 * 60 * 1000;

/** Shared account-level limiter so users cannot bypass it by switching sessions or API instances. */
export const sessionManagementRateLimiter: RequestHandler = async (req, res, next) => {
  try {
    const now = Date.now();
    const window = Math.floor(now / WINDOW_MS);
    const resetAt = (window + 1) * WINDOW_MS;
    const counters = mongoose.connection.db!.collection<{ _id: string; count: number; expiresAt: Date }>("session_management_limits");
    const filter = { _id: `${req.foundUser._id}:${window}` };
    const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(resetAt + WINDOW_MS) } };
    let counter;
    try {
      counter = await counters.findOneAndUpdate(filter, update, { upsert: true, returnDocument: "after" });
    } catch (error) {
      // Concurrent API instances may race to initialize this account/window counter.
      if (error.code !== 11000) throw error;
      counter = await counters.findOneAndUpdate(filter, update, { returnDocument: "after" });
    }
    if (!counter) throw new Error("Session management rate limit counter unavailable.");

    const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1000));
    res.set({
      "RateLimit-Limit": String(SESSION_MANAGEMENT_ACTIONS_PER_WINDOW),
      "RateLimit-Remaining": String(Math.max(0, SESSION_MANAGEMENT_ACTIONS_PER_WINDOW - counter.count)),
      "RateLimit-Reset": String(retryAfter),
    });
    if (counter.count > SESSION_MANAGEMENT_ACTIONS_PER_WINDOW) {
      res.set("Retry-After", String(retryAfter)).status(429).json({
        error: "Too many session changes. Please wait before trying again.",
        retryAfter,
      });
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
};
