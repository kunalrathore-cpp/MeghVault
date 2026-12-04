import "dotenv/config";
import { cleanOrphanThumbnails } from "./services/thumbnail.service.js";
import { cleanAccountDeletionJobs } from "./services/accountDeletion.service.js";
import { createHttpApp } from "./httpApp.js";
import { connectDB } from "./config/db.js";
import { initializeImportSettings } from "./services/importSettings.service.js";
import { cleanExpiredUploads } from "./services/directUpload.service.js";
import { objectStorageEnabled } from "./services/objectStorage.service.js";
import { startCleanupWorker } from "./services/cleanupWorker.service.js";
// connectDB
await connectDB();
await initializeImportSettings();
if (objectStorageEnabled()) {
  const worker = startCleanupWorker(async (signal) => { await cleanExpiredUploads({ signal }); await cleanAccountDeletionJobs(signal); await cleanOrphanThumbnails(signal); });
  // Keep Node's normal SIGTERM behavior; adding a handler here would suppress exit.
  process.once("exit", () => worker.stop());
}

const app = createHttpApp();
const port = Number.parseInt(process.env.PORT || "4000", 10);
const host = process.env.HOST?.trim() || "0.0.0.0";
app.listen(port, host, () => console.log(`App listening on port ${port} (${host})`));
