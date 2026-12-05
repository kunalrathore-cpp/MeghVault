import { spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
// TypeScript 7 runs a native Go compiler: Node heap flags do not constrain it.
// One checker avoids duplicated type graphs on small production instances.
const result = spawnSync(process.execPath, [
  "node_modules/typescript/bin/tsc", "-p", "tsconfig.build.json",
  "--singleThreaded", ...process.argv.slice(2),
], {
  cwd: root,
  stdio: "inherit",
  windowsHide: true,
  env: {
    ...process.env,
    GOMEMLIMIT: process.env.GOMEMLIMIT || "384MiB",
    GOGC: process.env.GOGC || "50",
  },
});

if (result.error || result.status !== 0) {
  console.error("Backend compilation failed; data copy skipped.");
  process.exitCode = result.status || 1;
} else {
  cpSync(new URL("../data", import.meta.url), new URL("../dist/data", import.meta.url), { recursive: true });
}
