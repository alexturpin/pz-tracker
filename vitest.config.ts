import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
export default defineConfig({
  plugins: [
    cloudflareTest({
      config: false,
      main: "./src/durable/tracker.ts",
      miniflare: {
        compatibilityDate: "2025-09-02",
        compatibilityFlags: ["nodejs_compat", "enable_ctx_exports"],
        durableObjects: { TRACKERS: { className: "Tracker", useSQLite: true } },
      },
    }),
  ],
});
