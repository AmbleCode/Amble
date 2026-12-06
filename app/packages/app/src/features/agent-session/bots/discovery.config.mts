import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../../../../vitest.config.mts";

const unitFiles = [
  "chat-search.test.ts",
  "conversation-export.test.ts",
  "actions.test.ts",
  "model.test.ts",
  "repository.test.ts",
  "model-selection.test.ts",
  "conversation.test.ts",
  "access.test.tsx",
  "screen.test.tsx",
  "chat-sync/controller.test.ts",
];
const browserFiles = [
  "workspace.browser.test.tsx",
  "conversation-panel.browser.test.tsx",
  "conversation-export-control.browser.test.tsx",
  "start-composer.browser.test.tsx",
  "chat-sync/hook.browser.test.tsx",
];
const projects = base.test?.projects as Array<{
  test: { name: string; include: string[] };
  [key: string]: unknown;
}>;

// Keep the normal Babel/Worklets, shared controls and browser fixture boundaries.
export default defineConfig({
  ...base,
  cacheDir: path.resolve(
    __dirname,
    "../../../../../../../output/song-discovery-20261022/vite-cache",
  ),
  optimizeDeps: {
    ...base.optimizeDeps,
    entries: browserFiles.map((file) => path.resolve(__dirname, file)),
    include: [
      ...(base.optimizeDeps?.include ?? []),
      "@floating-ui/react-native",
      "@tiptap/react",
      "react-native-svg",
    ],
  },
  test: {
    ...base.test,
    maxWorkers: 1,
    fileParallelism: false,
    projects: projects
      .filter((project) => ["unit", "browser"].includes(project.test.name))
      .map((project) =>
        Object.assign({}, project, {
          test: Object.assign({}, project.test, {
            maxWorkers: 1,
            fileParallelism: false,
            include: (project.test.name === "unit" ? unitFiles : browserFiles).map(
              (file) => `src/features/agent-session/bots/${file}`,
            ),
          }),
        }),
      ),
  },
});
