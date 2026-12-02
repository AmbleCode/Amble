import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: {
    alias: {
      "@getpaseo/protocol/studio-local-preview": fileURLToPath(
        new URL("../../../../../protocol/src/studio-local-preview.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["src/features/mobile-viewer/studio-local-preview/**/*.test.ts"],
    environment: "node",
    maxWorkers: 1,
    testTimeout: 5000,
  },
});
