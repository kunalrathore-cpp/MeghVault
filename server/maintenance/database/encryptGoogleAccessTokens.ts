import "dotenv/config";
import mongoose from "mongoose";
import { migrateGoogleAccessTokens } from "../../services/googleTokenStorage.service.js";
import { safeLogError } from "../../utils/safeLogError.util.js";

// Default is read-only. Never log token values, user identifiers, or database URIs.
const apply = process.argv.includes("--apply");
try {
  await mongoose.connect(process.env.MONGO_URI);
  const counts = await migrateGoogleAccessTokens(mongoose.connection.db!.collection("users"), apply);
  console.log({ mode: apply ? "apply" : "dry-run", ...counts });
  if (counts.invalid || counts.changedConcurrently) process.exitCode = 1;
} catch (error) {
  console.error("Token migration failed:", safeLogError(error));
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
