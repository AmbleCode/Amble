import { defineConfig } from "vitest/config";

/** Focused source fixtures without the application's unrelated browser setup. */
export default defineConfig({
  test: {
    environment: "node",
    include: [
      "src/features/verification/two-machine-acceptance/{model,runner,fixture,file-challenge,route,readiness,presentation,version}.test.ts",
    ],
  },
});
