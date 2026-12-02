import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import path from "node:path";
import base from "../../vitest.config.mjs";
import {
  startMcpAppsFixture,
  stopMcpAppsFixture,
  interactMcpApp,
  inspectMcpApp,
  inspectMcpAppAppearance,
  startMcpNetworkProbe,
  stopMcpNetworkProbe,
  runMcpNavigationAttack,
} from "../../../../test-fixtures/mcp-apps/browser-commands";

export default defineConfig({
  ...base,
  resolve: {
    ...base.resolve,
    alias: [
      {
        find: /^@getpaseo\/client\/internal\/daemon-client$/,
        replacement: path.resolve(import.meta.dirname, "../../../client/src/daemon-client.ts"),
      },
      ...(Array.isArray(base.resolve?.alias) ? base.resolve.alias : []),
    ],
  },
  test: {
    ...base.test,
    projects: [
      {
        extends: true,
        test: {
          name: "browser",
          include: ["src/features/mcp/mcp-apps/**/*.browser.test.tsx"],
          testTimeout: 60_000,
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [{ browser: "chromium" }],
            commands: {
              startMcpAppsFixture,
              stopMcpAppsFixture,
              interactMcpApp,
              inspectMcpApp,
              inspectMcpAppAppearance,
              startMcpNetworkProbe,
              stopMcpNetworkProbe,
              runMcpNavigationAttack,
            },
          },
        },
      },
    ],
  },
});
