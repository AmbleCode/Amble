import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../../../../../vitest.config.mts";

const projects = base.test?.projects as Array<{
  test: { name: string; include: string[] };
  [key: string]: unknown;
}>;
export default defineConfig({
  ...base,
  cacheDir: path.resolve(
    __dirname,
    "../../../../../../../../output/song-knowledge-20261018/vite-cache",
  ),
  optimizeDeps: {
    ...base.optimizeDeps,
    entries: [path.resolve(__dirname, "panel.browser.test.tsx")],
  },
  test: {
    ...base.test,
    projects: projects
      .filter((project) => project.test.name === "browser")
      .map((project) =>
        Object.assign({}, project, {
          test: Object.assign({}, project.test, {
            include: ["src/features/agent-session/bots/knowledge/panel.browser.test.tsx"],
          }),
        }),
      ),
  },
});
