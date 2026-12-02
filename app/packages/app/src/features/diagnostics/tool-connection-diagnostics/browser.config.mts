import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import path from "node:path";
import base from "../../../../vitest.config.mts";
export default defineConfig({
  ...base,
  optimizeDeps: {
    ...base.optimizeDeps,
    include: [...(base.optimizeDeps?.include ?? []), "@gorhom/bottom-sheet/lib/module/index.js"],
  },
  cacheDir: path.resolve(__dirname, "../../../../../../.dev/research12-tools-vite-cache"),
  test: {
    ...base.test,
    fileParallelism: false,
    projects: [
      {
        extends: true,
        test: {
          name: "browser",
          include: ["src/features/diagnostics/tool-connection-diagnostics/*.acceptance.tsx"],
          globalSetup: path.resolve(
            __dirname,
            "../../../../../../test-fixtures/tool-diagnostics/browser-fixture.ts",
          ),
          browser: {
            api: { host: "127.0.0.1", port: 5197, strictPort: true },
            enabled: true,
            provider: playwright(),
            headless: true,
            screenshotDirectory: path.resolve(
              __dirname,
              "../../../../../../../output/tool-diagnostics-drawer-20261017/failures",
            ),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
