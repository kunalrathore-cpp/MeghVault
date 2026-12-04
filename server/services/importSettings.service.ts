import mongoose from "mongoose";
import { z } from "zod";
import { importProvidersSchema, importSettingsPatchSchema } from "../validators/importSettings.validator.js";
import type { ImportSettings, ImportSettingsAudit } from "../types/importSettings.js";

const SETTINGS_ID = "cloud-imports";
const storedSettingsSchema = z.object({
  _id: z.literal(SETTINGS_ID), enabled: z.boolean(), providers: importProvidersSchema,
  message: z.string().max(200), revision: z.number().int().nonnegative(), updatedAt: z.date(),
});
export const importSettingsCollection = () => mongoose.connection.db!.collection<ImportSettings>("application_settings");
const auditCollection = () => mongoose.connection.db!.collection<ImportSettingsAudit>("import_settings_audit");
export const importsEmergencyDisabled = () => process.env.IMPORTS_ENABLED?.trim().toLowerCase() === "false";

export async function initializeImportSettings() {
  // Startup initialization preserves saved state; runtime reads never recreate a missing record.
  try {
    await importSettingsCollection().updateOne({ _id: SETTINGS_ID }, { $setOnInsert: {
      enabled: true, providers: { "google-drive": true, "google-photos": true, github: true },
      message: "", revision: 0, updatedAt: new Date(), updatedBy: null,
    } }, { upsert: true });
  } catch (error) { if (error.code !== 11000) throw error; }
  await auditCollection().createIndex({ revision: 1 }, { unique: true });
  await mongoose.connection.db!.collection("import_settings_rate_limits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

export async function readImportSettings(session?: mongoose.mongo.ClientSession): Promise<ImportSettings> {
  // Admission reads always use the primary, without an application cache.
  const record = await importSettingsCollection().findOne({ _id: SETTINGS_ID }, { session, readPreference: "primary" });
  if (!record || !storedSettingsSchema.safeParse(record).success) throw new Error("Import configuration is unavailable.");
  return record;
}

export function publicImportAvailability(settings: ImportSettings) {
  const enabled = settings.enabled && !importsEmergencyDisabled();
  return { enabled,
    providers: Object.fromEntries(Object.entries(settings.providers).map(([key, value]) => [key, enabled && value])) as ImportSettings["providers"],
    message: settings.message || "Cloud imports are temporarily unavailable. You can still upload files from your device.",
  };
}

export function mergeImportSettings(current: ImportSettings, patch: z.infer<typeof importSettingsPatchSchema>) {
  return { enabled: patch.enabled ?? current.enabled, providers: { ...current.providers, ...patch.providers }, message: patch.message ?? current.message };
}
export class ImportSettingsConflict extends Error {}

export async function updateImportSettings(actorId: mongoose.Types.ObjectId, patch: z.infer<typeof importSettingsPatchSchema>) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      const current = await readImportSettings(session);
      if (current.revision !== patch.revision) throw new ImportSettingsConflict("Import settings changed in another window. Review the latest settings and try again.");
      const after = mergeImportSettings(current, patch);
      if (after.enabled === current.enabled && after.message === current.message && Object.keys(current.providers).every((key) => after.providers[key] === current.providers[key])) return current;
      const now = new Date();
      const updated = await importSettingsCollection().findOneAndUpdate({ _id: SETTINGS_ID, revision: patch.revision }, {
        $set: { ...after, updatedAt: now, updatedBy: actorId }, $inc: { revision: 1 },
      }, { session, returnDocument: "after" });
      if (!updated) throw new ImportSettingsConflict("Import settings changed. Reload and try again.");
      await auditCollection().insertOne({ revision: updated.revision, actorId, createdAt: now,
        before: { enabled: current.enabled, providers: current.providers, message: current.message }, after,
      }, { session });
      return updated;
    }, { readPreference: "primary", writeConcern: { w: "majority" } });
  } finally { await session.endSession(); }
}
