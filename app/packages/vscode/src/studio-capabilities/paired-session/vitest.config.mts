import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@getpaseo\/client$/,
        replacement: fileURLToPath(new URL("../../../../client/src/index.ts", import.meta.url)),
      },
      {
        find: "@getpaseo/client/owner-routing",
        replacement: fileURLToPath(
          new URL("../../../../client/src/owner-routing/index.ts", import.meta.url),
        ),
      },
    ],
  },
  test: {
    include: ["src/studio-capabilities/paired-session/**/*.test.ts"],
    environment: "node",
    maxWorkers: 1,
    testTimeout: 10000,
  },
});
