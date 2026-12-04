import type { RequestHandler } from "express";
import mongoose from "mongoose";

/** Shared per-admin fixed-window counters across API instances. */
export const importSettingsWriteLimiter: RequestHandler = async (req, res, next) => {
  try {
    const now = Date.now();
    const resetAt = (Math.floor(now / 60_000) + 1) * 60_000;
    const collection = mongoose.connection.db!.collection<{ _id: string; count: number; expiresAt: Date }>("import_settings_rate_limits");
    const filter = { _id: `${req.foundUser._id}:${Math.floor(now / 60_000)}` };
    const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(resetAt + 60_000) } };
    let counter;
    try { counter = await collection.findOneAndUpdate(filter, update, { upsert: true, returnDocument: "after" }); }
    catch (error) {
      if (error.code !== 11000) throw error;
      counter = await collection.findOneAndUpdate(filter, update, { returnDocument: "after" });
    }
    if (!counter) throw new Error("Import settings rate limit unavailable.");
    const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1000));
    res.set({ "RateLimit-Limit": "10", "RateLimit-Remaining": String(Math.max(0, 10 - counter.count)), "RateLimit-Reset": String(retryAfter) });
    if (counter.count > 10) { res.set("Retry-After", String(retryAfter)).status(429).json({ error: "Too many import setting changes. Wait a minute and try again.", retryAfter }); return; }
    next();
  } catch (error) { next(error); }
};
