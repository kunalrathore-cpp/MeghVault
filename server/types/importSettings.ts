import type { Types } from "mongoose";
import type { ImportProvider } from "../validators/importSettings.validator.js";

export type ImportSettings = {
  _id: string; enabled: boolean; providers: Record<ImportProvider, boolean>; message: string;
  revision: number; updatedAt: Date; updatedBy: Types.ObjectId | null;
};
export type ImportSettingsAudit = {
  revision: number; actorId: Types.ObjectId; createdAt: Date;
  before: Pick<ImportSettings, "enabled" | "providers" | "message">;
  after: Pick<ImportSettings, "enabled" | "providers" | "message">;
};
