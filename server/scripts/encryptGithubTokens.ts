import "dotenv/config";
import mongoose from "mongoose";
import { encryptToken, decryptToken } from "../services/encryption.service.js";

// Dry run by default. Compare-and-set prevents overwriting a concurrent reconnect.
const apply = process.argv.includes("--run");
if (!process.env.MONGO_URI || !process.env.TOKEN_ENCRYPTION_SECRET) throw new Error("Database and token encryption configuration are required.");
await mongoose.connect(process.env.MONGO_URI);
try {
  const users = mongoose.connection.db!.collection("users");
  let pending = 0, changed = 0, unreadable = 0;
  const cursor = users.find({ "integrations.github.accessToken": { $type: "string", $ne: "" } }, { projection: { "integrations.github.accessToken": 1 } });
  for await (const user of cursor) {
    const token = user.integrations.github.accessToken as string;
    if (token.includes(":")) {
      try { decryptToken(token); } catch { unreadable++; }
      continue;
    }
    pending++;
    if (apply) {
      const result = await users.updateOne({ _id: user._id, "integrations.github.accessToken": token }, { $set: { "integrations.github.accessToken": encryptToken(token) } });
      changed += result.modifiedCount;
    }
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", plaintextFound: pending, encrypted: changed, reconnectRequired: unreadable }));
  if (unreadable) process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
