import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
const directory = fileURLToPath(new URL("./", import.meta.url));
export default defineConfig({
  root: directory,
  cacheDir: path.join(directory, ".cache/node"),
  resolve: {
    alias: [
      {
        find: /^@amble\/plugin$/,
        replacement: path.join(directory, "../../packages/plugin/src/index.ts"),
      },
    ],
  },
  test: {
    include: ["server/*.test.ts", "client/*.test.ts"],
    testTimeout: 10_000,
    fileParallelism: false,
  },
});
