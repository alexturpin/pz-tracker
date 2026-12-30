import { defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/worker.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "pz-tracker",
    compatibilityDate: "2025-09-02",
    // The app uses its own Tracker class through the Worker's typed loopback binding.
    compatibilityFlags: ["nodejs_compat", "enable_ctx_exports"],
    entrypoint,
    exports: { Tracker: exports.durableObject({ storage: "sqlite" }) },
    observability: { enabled: true },
  },
});
