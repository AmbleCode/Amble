import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../../../../../vitest.config.mts";

// Exercise the real slot renderer without discovering unrelated app readers.
const projects = base.test?.projects as Array<{ test: { name: string }; [key: string]: unknown }>;
export default defineConfig({
  ...base,
  cacheDir: path.resolve(__dirname, "../../../../../../.cache/chords-browser-20261105"),
  optimizeDeps: {
    noDiscovery: true,
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@testing-library/react",
    ],
  },
  test: {
    ...base.test,
    maxWorkers: 1,
    projects: projects
      .filter((project) => project.test.name === "browser")
      .map((project) =>
        Object.assign({}, project, {
          test: Object.assign({}, project.test, {
            include: ["src/features/agent-session/bots/extensions/slot.browser.test.tsx"],
          }),
        }),
      ),
  },
});
