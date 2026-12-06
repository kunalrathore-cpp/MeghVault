import { config } from "zod/v4/core";

// Run before routes/schemas: even a caught JIT probe produces a CSP violation.
// Classic Zod and zod/mini share this configuration and retain runtime validation.
config({ jitless: true });
