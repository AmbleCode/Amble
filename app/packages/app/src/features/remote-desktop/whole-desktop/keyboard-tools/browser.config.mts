import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../../../../../vitest.config.mts";

const projects = base.test?.projects as Array<{
  test: { name: string; include: string[] };
  [key: string]: unknown;
}>;
export default defineConfig({
  ...base,
  cacheDir: path.resolve(__dirname, "node_modules/.vite"),
  define: {
    ...base.define,
    __KEYBOARD_EVIDENCE_DIR__: JSON.stringify(path.resolve(__dirname, "evidence")),
  },
  optimizeDeps: {
    ...base.optimizeDeps,
    include: [...(base.optimizeDeps?.include ?? []), "@gorhom/portal"],
    entries: [path.resolve(__dirname, "palette.browser.test.tsx")],
  },
  test: {
    ...base.test,
    projects: projects
      .filter((project) => project.test.name === "browser")
      .map((project) =>
        Object.assign({}, project, {
          test: Object.assign({}, project.test, {
            include: [
              "src/features/remote-desktop/whole-desktop/keyboard-tools/palette.browser.test.tsx",
            ],
          }),
        }),
      ),
  },
});
