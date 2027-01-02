import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/worker.ts" with { type: "cf-worker" };

const domain =
  process.env.PZ_DOMAIN ??
  (existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")).PZ_DOMAIN : undefined);

export default defineConfig({
  worker: {
    name: "pz-tracker",
    ...(domain ? { domains: [domain], workersDev: false, previewUrls: false } : {}),
    compatibilityDate: "2025-09-02",
    // The app uses its own Tracker class through the Worker's typed loopback binding.
    compatibilityFlags: ["nodejs_compat", "enable_ctx_exports"],
    entrypoint,
    exports: { Tracker: exports.durableObject({ storage: "sqlite" }) },
    // Tracker links grant edit access. Keep request paths out of invocation logs.
    observability: { enabled: true, logs: { enabled: true, invocationLogs: false } },
  },
});
