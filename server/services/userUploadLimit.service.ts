import User from "../models/user.model.js";
import { getUserUploadLimit, UploadError } from "../utils/uploadLimit.util.js";

/** One promise per import batch; never trust a policy supplied in an import request. */
export async function loadUserUploadLimit(userId: unknown): Promise<number> {
  const user = await User.findById(userId).select("maxUploadSize").lean();
  if (!user) throw new UploadError(404, "User not found.");
  return getUserUploadLimit(user);
}
