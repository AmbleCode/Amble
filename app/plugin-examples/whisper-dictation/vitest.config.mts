import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@amble\/plugin$/,
        replacement: fileURLToPath(new URL("../../packages/plugin/src/index.ts", import.meta.url)),
      },
    ],
  },
  test: {
    include: ["plugin-examples/whisper-dictation/*.test.ts"],
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
  },
});
