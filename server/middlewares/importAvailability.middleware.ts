import type { RequestHandler } from "express";
import { importsEmergencyDisabled, publicImportAvailability, readImportSettings } from "../services/importSettings.service.js";
import type { ImportProvider } from "../validators/importSettings.validator.js";
import { getImportBandwidth, runWithImportBandwidth } from "../services/importBandwidth.service.js";

/** Blocks new jobs; an existing import retains its cancellation/cleanup flow. */
export const requireImportsEnabled = (provider: ImportProvider): RequestHandler => async (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (importsEmergencyDisabled()) {
    res.status(503).json({ error: "Cloud imports are temporarily unavailable. You can still upload files from your device.", code: "IMPORTS_DISABLED" });
    return;
  }
  try {
    const availability = publicImportAvailability(await readImportSettings());
    if (!availability.providers[provider]) {
      res.status(503).json({ code: "IMPORTS_DISABLED", provider, error: availability.message });
      return;
    }
  } catch {
    res.status(503).json({ code: "IMPORTS_UNAVAILABLE", error: "Import availability could not be verified. Please try again shortly." });
    return;
  }
  // Use the matched route, not the URL spelling: Express accepts case and trailing-slash variants.
  if (req.method === "POST" && req.route?.path === "/import") {
    try {
      const allowance = await getImportBandwidth(req.foundUser);
      if (!allowance.canImport) { res.status(403).json({ code: "IMPORT_BANDWIDTH_EXHAUSTED", error: allowance.message }); return; }
    } catch { res.status(503).json({ error: "Import allowance could not be verified." }); return; }
    runWithImportBandwidth(req.foundUser, next);
    return;
  }
  next();
};
