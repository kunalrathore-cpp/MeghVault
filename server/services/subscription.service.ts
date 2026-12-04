import { FREE_PLAN } from "../config/plans.js";
import type { UserRecord } from "../types/records.js";
import { toApiByteSize } from "../utils/byteSize.util.js";
import { PROFILE_IMAGE_COOLDOWN_MS, PROFILE_IMAGE_MAX_BYTES } from "../utils/profileImage.util.js";
import { MAX_SESSIONS_PER_USER } from "./session.service.js";
import { IMPORT_CYCLE_MS, DEFAULT_IMPORT_LIMIT } from "./importBandwidth.service.js";

export function accountPlan(user: { plan?: string }) {
  if (user.plan !== undefined && user.plan !== FREE_PLAN.id) throw new Error("Account plan is not supported.");
  return FREE_PLAN.id;
}
function bytes(value: unknown) {
  const result = toApiByteSize(value);
  if (result === null) throw new Error("Account subscription limits are unavailable.");
  return result;
}
export function subscriptionForUser(user: UserRecord) {
  return {
    plan: accountPlan(user), name: FREE_PLAN.name, priceInRupees: FREE_PLAN.priceInRupees,
    account: { id: String(user._id), email: user.email },
    limits: {
      storageInBytes: bytes(user.maxStorageInBytes), uploadInBytes: bytes(user.maxUploadSize),
      importInBytes: bytes(user.maxImportBandwidthInBytes ?? DEFAULT_IMPORT_LIMIT), importCycleDays: IMPORT_CYCLE_MS / 86400000,
      profileImageInBytes: String(PROFILE_IMAGE_MAX_BYTES), profileImageCooldownSeconds: PROFILE_IMAGE_COOLDOWN_MS / 1000, maxSessions: MAX_SESSIONS_PER_USER,
    }, features: FREE_PLAN.features,
  };
}
