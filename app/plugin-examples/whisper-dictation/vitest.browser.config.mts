import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import { fileURLToPath } from "node:url";
import appConfig from "../../packages/app/vitest.config.mts";

const source = (file: string) => fileURLToPath(new URL(file, import.meta.url));
export default defineConfig({
  ...appConfig,
  server: { ...appConfig.server, host: "127.0.0.1", port: 17348, strictPort: true },
  resolve: {
    ...appConfig.resolve,
    alias: [
      {
        find: /^@amble\/plugin\/client\/ui$/,
        replacement: source("../../packages/plugin/src/client/ui.ts"),
      },
      {
        find: /^@amble\/plugin\/client\/react-native$/,
        replacement: source("../../packages/plugin/src/client/react-native.ts"),
      },
      {
        find: /^@amble\/plugin\/client$/,
        replacement: source("../../packages/plugin/src/client/index.ts"),
      },
      { find: /^@amble\/plugin$/, replacement: source("../../packages/plugin/src/index.ts") },
      ...(appConfig.resolve!.alias as []),
    ],
  },
  test: {
    include: ["plugin-examples/whisper-dictation/client/dictation.browser.test.mts"],
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 30_000,
    browser: {
      enabled: true,
      api: { host: "127.0.0.1", port: 17348, strictPort: true },
      provider: playwright({ actionTimeout: 5000 }),
      headless: true,
      instances: [{ browser: "chromium" }],
    },
  },
});
