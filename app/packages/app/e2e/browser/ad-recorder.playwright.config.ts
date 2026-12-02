import { defineConfig } from "@playwright/test";
import path from "node:path";

/** Standalone synthetic recorder smoke, without the normal app global setup. */
export default defineConfig({
  testDir: __dirname,
  testMatch: "ad-recorder.smoke.spec.ts",
  outputDir: path.resolve(__dirname, "../../../../../output/ad-recorder-smoke"),
  workers: 1,
  reporter: "list",
  use: { browserName: "chromium", headless: true },
});
