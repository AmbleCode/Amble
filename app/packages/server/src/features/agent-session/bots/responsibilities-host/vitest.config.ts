import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 10000,
    include: ["src/features/agent-session/bots/responsibilities-host/*.test.ts"],
  },
});
