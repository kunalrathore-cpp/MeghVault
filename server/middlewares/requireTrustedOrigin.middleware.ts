import type { RequestHandler } from "express";
import { getAllowedOrigins, normalizeOrigin } from "../utils/origin.util.js";

const allowedOrigins = getAllowedOrigins();

/** Protect cookie-authenticated writes against cross-site form/fetch requests. */
export const requireTrustedOrigin: RequestHandler = (req, res, next) => {
  const source = req.get("origin") || req.get("referer");
  const origin = normalizeOrigin(source);
  if (!origin || !allowedOrigins.has(origin)) {
    return res.status(403).json({
      code: "UNTRUSTED_ORIGIN",
      error: "This account security request could not be verified. Reload MeghVault and try again.",
    });
  }
  return next();
};
