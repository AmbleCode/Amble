import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../../../../../vitest.config.mts";
const projects = base.test?.projects as Array<{ test: { name: string }; [key: string]: unknown }>;
export default defineConfig({
  ...base,
  cacheDir: path.resolve(
    __dirname,
    "../../../../../../../../output/song-specialist-sharing-20261023/vite-cache",
  ),
  optimizeDeps: {
    ...base.optimizeDeps,
    include: [...(base.optimizeDeps?.include ?? []), "react-native-svg"],
    entries: [path.resolve(__dirname, "sharing.browser.test.tsx")],
  },
  test: {
    ...base.test,
    maxWorkers: 1,
    projects: projects
      .filter((project) => project.test.name === "browser")
      .map((project) =>
        Object.assign({}, project, {
          test: {
            ...project.test,
            include: ["src/features/agent-session/bots/sharing/sharing.browser.test.tsx"],
          },
        }),
      ),
  },
});
