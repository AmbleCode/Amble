import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../../../../vitest.config.mts";

const projects = base.test?.projects as Array<{
  test: { name: string; include: string[] };
  [key: string]: unknown;
}>;
export default defineConfig({
  ...base,
  cacheDir: path.resolve(__dirname, "../../../../../../../output/event-triggers/vite-cache"),
  optimizeDeps: {
    ...base.optimizeDeps,
    entries: [path.resolve(__dirname, "editor.browser.test.tsx")],
  },
  test: {
    ...base.test,
    projects: projects
      .filter((project) => project.test.name === "browser")
      .map((project) =>
        Object.assign({}, project, {
          test: Object.assign({}, project.test, {
            include: ["src/features/events-and-schedules/event-triggers/editor.browser.test.tsx"],
          }),
        }),
      ),
  },
});
