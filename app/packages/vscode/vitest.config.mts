import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      vscode: fileURLToPath(new URL("./src/studio-shell/tests/editor-module.ts", import.meta.url)),
      "@getpaseo/client/owner-routing": fileURLToPath(
        new URL("../client/src/owner-routing/index.ts", import.meta.url),
      ),
      "@getpaseo/client": fileURLToPath(new URL("../client/src/index.ts", import.meta.url)),
      "@getpaseo/server/local-client": fileURLToPath(
        new URL("../server/src/features/pairing/local-client-connection/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/**/*.browser.test.ts"],
    environment: "node",
    // The first client connect in a file imports the generated outbound validator, which takes
    // longer than the 5 s default on a cold transform cache.
    testTimeout: 30_000,
  },
});
