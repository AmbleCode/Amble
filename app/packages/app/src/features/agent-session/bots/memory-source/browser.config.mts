import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../../../../../vitest.config.mts";

const projects = base.test?.projects as Array<{
  test: { name: string; include: string[] };
  [key: string]: unknown;
}>;
export default defineConfig({
  ...base,
  cacheDir: path.resolve(__dirname, "../../../../../../../../output/bot-app-memory/vite-cache"),
  optimizeDeps: {
    ...base.optimizeDeps,
    entries: [path.resolve(__dirname, "section.browser.test.tsx")],
  },
  test: {
    ...base.test,
    projects: projects
      .filter((project) => project.test.name === "browser")
      .map((project) =>
        Object.assign({}, project, {
          test: Object.assign({}, project.test, {
            include: ["src/features/agent-session/bots/memory-source/section.browser.test.tsx"],
          }),
        }),
      ),
  },
});
