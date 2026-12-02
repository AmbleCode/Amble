import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import path from "node:path";
import base from "../../../../vitest.config.mjs";

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    projects: [
      {
        extends: true,
        test: {
          name: "browser",
          include: ["src/features/app-development/visual-source-edit/*.acceptance.tsx"],
          globalSetup: path.resolve(
            __dirname,
            "../../../../../../test-fixtures/visual-source/browser-fixture.ts",
          ),
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
