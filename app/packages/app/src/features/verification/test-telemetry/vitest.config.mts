import { defineConfig } from "vitest/config";

// Pure owning suites only; no app setup, renderer, provider, Metro or native fixture.
export default defineConfig({
  test: {
    include: [
      "app/packages/app/src/features/verification/test-telemetry/{recorder,model,client-frames}.test.ts",
    ],
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 5000,
  },
});
