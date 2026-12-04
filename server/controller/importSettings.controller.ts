import type { RequestHandler } from "express";
import { ImportSettingsConflict, importsEmergencyDisabled, publicImportAvailability, readImportSettings, updateImportSettings } from "../services/importSettings.service.js";
import { importSettingsPatchSchema } from "../validators/importSettings.validator.js";
import type { ImportSettings } from "../types/importSettings.js";
import { getImportBandwidth } from "../services/importBandwidth.service.js";

const adminResponse = (settings: ImportSettings) => ({ settings: {
  enabled: settings.enabled, providers: settings.providers, message: settings.message,
  revision: settings.revision, updatedAt: settings.updatedAt.toISOString(),
  updatedBy: settings.updatedBy?.toString() ?? null, emergencyDisabled: importsEmergencyDisabled(),
} });
export const getImportAvailability: RequestHandler = async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const availability = publicImportAvailability(await readImportSettings());
    const bandwidth = await getImportBandwidth(req.foundUser);
    res.json({ ...availability, bandwidth, providers: Object.fromEntries(Object.entries(availability.providers).map(([key, value]) => [key, value && bandwidth.canImport])), message: bandwidth.canImport ? availability.message : bandwidth.message });
  }
  catch { res.status(503).json({ code: "IMPORTS_UNAVAILABLE", error: "Import availability could not be verified. Please try again shortly." }); }
};
export const getAdminImportSettings: RequestHandler = async (_req, res, next) => {
  try { res.set("Cache-Control", "private, no-store").json(adminResponse(await readImportSettings())); }
  catch (error) { next(error); }
};
export const patchAdminImportSettings: RequestHandler = async (req, res, next) => {
  try {
    const settings = await updateImportSettings(req.foundUser._id, importSettingsPatchSchema.parse(req.body));
    res.set("Cache-Control", "private, no-store").json(adminResponse(settings));
  } catch (error) {
    if (error instanceof ImportSettingsConflict) { res.status(409).json({ code: "IMPORT_SETTINGS_CONFLICT", error: error.message }); return; }
    next(error);
  }
};
