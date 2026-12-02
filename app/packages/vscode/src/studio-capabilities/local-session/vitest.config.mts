import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: {
    alias: {
      "@getpaseo/protocol/studio-local-preview": fileURLToPath(
        new URL("../../../../protocol/src/studio-local-preview.ts", import.meta.url),
      ),
      "@getpaseo/client": fileURLToPath(
        new URL("../../../../client/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["src/studio-connection/**/*.test.ts", "src/studio-capabilities/**/*.test.ts"],
    exclude: ["src/**/*.browser.test.ts"],
    environment: "node",
    maxWorkers: 1,
  },
});
