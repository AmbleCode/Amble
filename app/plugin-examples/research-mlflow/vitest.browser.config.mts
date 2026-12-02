import path from "node:path";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
const directory = fileURLToPath(new URL("./", import.meta.url));
const app = fileURLToPath(new URL("../../", import.meta.url));
export default defineConfig({
  root: directory,
  server: { fs: { allow: [app, path.dirname(realpathSync(path.join(app, "node_modules")))] } },
  cacheDir: path.join(directory, ".cache/browser"),
  esbuild: { jsx: "automatic" },
  optimizeDeps: {
    include: [
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "react",
      "react-dom/client",
      "@amble/plugin/client/react-native",
      "react-native",
      "zod",
      "use-sync-external-store/shim/with-selector",
      "@codemirror/language",
      "@codemirror/legacy-modes/mode/clike",
      "@codemirror/legacy-modes/mode/swift",
      "@lezer/javascript",
      "@lezer/json",
      "@lezer/css",
      "@lezer/cpp",
      "@lezer/go",
      "@lezer/html",
      "@lezer/java",
      "@lezer/python",
      "@lezer/markdown",
      "@lezer/php",
      "@lezer/rust",
      "@lezer/xml",
      "@lezer/yaml",
      "lezer-elixir",
      "@lezer/highlight",
      "@lezer/common",
      "@lezer/lr",
    ],
  },
  resolve: {
    alias: [
      // Outside a native sheet the host's TextInput wrapper renders this same RN-web input.
      {
        find: /^@amble\/plugin\/client\/react-native$/,
        replacement: path.join(app, "node_modules/react-native-web/dist/index.js"),
      },
      {
        find: /^@amble\/plugin\/client$/,
        replacement: path.join(app, "packages/plugin/src/client/index.ts"),
      },
      { find: /^@amble\/plugin$/, replacement: path.join(app, "packages/plugin/src/index.ts") },
      {
        find: /^react-native$/,
        replacement: path.join(app, "node_modules/react-native-web/dist/index.js"),
      },
      { find: "@", replacement: path.join(app, "packages/app/src") },
      { find: /^react$/, replacement: path.join(app, "node_modules/react") },
      { find: /^react-dom/, replacement: path.join(app, "node_modules/react-dom") },
    ],
  },
  test: {
    include: ["client/panel.browser.test.mts"],
    browser: {
      enabled: true,
      provider: playwright({ actionTimeout: 5000 }),
      headless: true,
      instances: [{ browser: "chromium" }],
    },
  },
});
