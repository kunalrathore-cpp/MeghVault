import type { RequestHandler } from "express";
import { getR2StorageMetrics, CloudflareAnalyticsError } from "../services/cloudflareAnalytics.service.js";

export const getAdminR2Storage: RequestHandler = async (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try { res.json({ storage: await getR2StorageMetrics() }); }
  catch (error) {
    if (error instanceof CloudflareAnalyticsError) { res.set("Retry-After", "60").status(503).json({ code: "R2_ANALYTICS_UNAVAILABLE", error: error.message }); return; }
    next(error);
  }
};
