import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import preparedAppConfig from "../../packages/app/vitest.config.mts";

export default defineConfig({
  ...preparedAppConfig,
  root: fileURLToPath(new URL("./", import.meta.url)),
  test: {
    ...preparedAppConfig.test,
    projects: undefined,
    include: ["producer-intake.test.mts"],
    setupFiles: [fileURLToPath(new URL("../../packages/app/vitest.setup.ts", import.meta.url))],
    environment: "node",
  },
});
