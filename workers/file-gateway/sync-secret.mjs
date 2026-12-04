import { loadEnvFile } from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
// Pipe the secret directly to Wrangler; never print it or place it in argv.
loadEnvFile(fileURLToPath(new URL("../../server/.env", import.meta.url)));
const secret = process.env.MEDIA_GATEWAY_SECRET;
if (!secret || secret.length < 32) throw new Error("Set MEDIA_GATEWAY_SECRET in server/.env first (32+ random characters).");
const cli = fileURLToPath(new URL("node_modules/wrangler/bin/wrangler.js", import.meta.url));
const result = spawnSync(process.execPath, [cli, "secret", "put", "MEDIA_GATEWAY_SECRET"], { input: secret, stdio: ["pipe", "inherit", "inherit"] });
process.exitCode = result.status ?? 1;
