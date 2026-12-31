import { defineConfig, configDefaults } from "vitest/config";
import { searchForWorkspaceRoot } from "vite";
import { playwright } from "@vitest/browser-playwright";
import path from "path";
import fs from "fs";
import { createRequire } from "node:module";
import { transformSync } from "@babel/core";
import type * as BabelTypes from "@babel/types";
import type { NodePath } from "@babel/traverse";
import { build } from "esbuild";
import { pdfFrameState } from "./src/file-pane/pdf-preview/browser-commands";
import {
  officeLayoutFrameState,
  officeLayoutScrollThenReading,
  officeLayoutPlayAudio,
} from "./src/features/file-previews/office-preview/testing";

const babelRequire = createRequire(path.resolve(__dirname, "../../package.json"));
const worklets = babelRequire.resolve("react-native-worklets/plugin");
import {
  startMcpAppsFixture,
  stopMcpAppsFixture,
  interactMcpApp,
  inspectMcpApp,
  inspectMcpAppAppearance,
  startMcpNetworkProbe,
  stopMcpNetworkProbe,
  runMcpNavigationAttack,
} from "../../test-fixtures/mcp-apps/browser-commands";
import {
  startConversationMcpFixture,
  stopConversationMcpFixture,
  inspectConversationMcp,
  conversationMcpMethods,
} from "../../test-fixtures/conversation-mcp-apps/commands";

// Set this before Vite resolves dependencies and Vitest starts its workers.
Object.assign(process.env, { NODE_ENV: "test" });

const appNodeModules = path.resolve(__dirname, "node_modules");
const rootNodeModules = path.resolve(__dirname, "../../node_modules");
const resolvePackageEntry = (packageName: string) => {
  const appPackagePath = path.resolve(appNodeModules, packageName);
  return fs.existsSync(appPackagePath)
    ? appPackagePath
    : path.resolve(rootNodeModules, packageName);
};

const LUCIDE_CATALOG_ID = "\0lucide-catalog";
const LUCIDE_ICON_ID_PREFIX = "\0lucide-icon:";
// Draws a span named after the icon file, `arrow-down-0-1` as `ArrowDown01`.
// A forwardRef object, as the real icons are. A bare function with one parameter would read as a
// render function to Button's icon slot, which calls it with a colour string.
const LUCIDE_STUB_SOURCE = `import { createElement, forwardRef } from "react";
function lucideIconStub(file) {
  const name = file.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
  return forwardRef(function LucideIconStub({ color, size }, _ref) {
    return createElement("span", { "data-icon": name, color, size });
  });
}`;

export default defineConfig({
  ...(process.env.PASEO_VITEST_CACHE_DIR ? { cacheDir: process.env.PASEO_VITEST_CACHE_DIR } : {}),
  plugins: [
    {
      name: "lucide-icon-stubs",
      enforce: "pre",
      // The real icons draw through react-native-svg. A test draws a span that names its icon, so
      // it can assert which icon a surface chose. The catalog exports the real barrel's names over
      // those spans, so name lookups see every Lucide icon.
      resolveId(source) {
        if (source === "lucide-react-native") return LUCIDE_CATALOG_ID;
        const icon = /^lucide-react-native\/icons\/([\w-]+)$/.exec(source);
        if (!icon) return;
        // A misspelled icon file fails here as it does in Metro.
        const file = path.resolve(
          resolvePackageEntry("lucide-react-native"),
          `dist/esm/icons/${icon[1]}.mjs`,
        );
        if (!fs.existsSync(file)) throw new Error(`lucide-react-native has no icon "${icon[1]}"`);
        return `${LUCIDE_ICON_ID_PREFIX}${icon[1]}`;
      },
      load(id) {
        if (id.startsWith(LUCIDE_ICON_ID_PREFIX)) {
          const file = id.slice(LUCIDE_ICON_ID_PREFIX.length);
          return `${LUCIDE_STUB_SOURCE}\nexport default lucideIconStub(${JSON.stringify(file)});`;
        }
        if (id !== LUCIDE_CATALOG_ID) return;
        const barrel = fs.readFileSync(
          path.resolve(
            resolvePackageEntry("lucide-react-native"),
            "dist/esm/lucide-react-native.mjs",
          ),
          "utf8",
        );
        const exports = [
          ...barrel.matchAll(/^export \{([^}]*)\} from '\.\/icons\/([\w-]+)\.mjs';$/gm),
        ];
        return [
          LUCIDE_STUB_SOURCE,
          ...exports.map(
            ([, names, file], index) =>
              `const icon${index} = lucideIconStub(${JSON.stringify(file)});\nexport { ${[
                ...names.matchAll(/default as (\w+)/g),
              ]
                .map(([, name]) => `icon${index} as ${name}`)
                .join(", ")} };`,
          ),
        ].join("\n");
      },
      transform(source, id) {
        if (
          path.resolve(id.split("?")[0]) !==
          path.resolve(__dirname, "src/plugins/lucide-catalog/catalog.ts")
        ) {
          return;
        }
        // Metro resolves literal requires lazily; Vite leaves them to Node CJS, which would hit
        // react-native's Flow entrypoint. Substitute the same per-icon stub and validate paths.
        const lucideRoot = resolvePackageEntry("lucide-react-native");
        const rewritten = source.replace(
          /require\("lucide-react-native\/icons\/([\w-]+)"\)/g,
          (_, name: string) => {
            const file = path.resolve(lucideRoot, `dist/esm/icons/${name}.mjs`);
            if (!fs.existsSync(file)) throw new Error(`lucide-react-native has no icon "${name}"`);
            return `lucideIconStub(${JSON.stringify(name)})`;
          },
        );
        return { code: `${LUCIDE_STUB_SOURCE}\n${rewritten}`, map: null };
      },
    },
    {
      name: "bundle-expo-runtime",
      // Expo initializes import.meta through a literal require of TypeScript.
      // Bundle that boundary so Node need not resolve Metro's extensionless require.
      async transform(_source, id) {
        if (!id.endsWith("/expo/src/winter/runtime.ts")) return;
        const result = await build({
          entryPoints: [id],
          bundle: true,
          format: "esm",
          platform: "neutral",
          define: { __DEV__: "false" },
          write: false,
        });
        return { code: result.outputFiles[0].text, map: null };
      },
    },
    {
      name: "markdown-wasm-commonjs-export",
      transform(source, id) {
        // The ESM package contains a CommonJS WASM factory. Metro handles the
        // interop; Vite needs an ESM export instead of the CommonJS trailer.
        // Vite can request the file with a version query (`md4c.js?v=<hash>`), so match the
        // path without it.
        if (!id.split("?")[0].endsWith("/lib/module/web/wasm/md4c.js")) return;
        const trailer = source.lastIndexOf("\nif (typeof exports === 'object'");
        if (trailer < 0) throw new Error("Markdown WASM CommonJS trailer was not found");
        return {
          code: `${source.slice(0, trailer)}\nexport default createMd4cModule;`,
          map: null,
        };
      },
    },
    {
      name: "unistyles-mock-breakpoints",
      enforce: "pre",
      transform(source, id) {
        // Tests that hand-mock react-native-unistyles pass { xs, md } breakpoint values
        // through unresolved; wrap their factory so the window width picks the value.
        if (!/\.test\.tsx?$/.test(id.split("?")[0])) return;
        if (!source.includes('vi.mock("react-native-unistyles"')) return;
        const result = transformSync(source, {
          filename: id,
          babelrc: false,
          configFile: false,
          parserOpts: { plugins: ["typescript", "jsx"] },
          plugins: [
            ({ types: t }: { types: typeof BabelTypes }) => ({
              visitor: {
                CallExpression(callPath: NodePath<BabelTypes.CallExpression>) {
                  const { node } = callPath;
                  const callee = node.callee;
                  const factory = node.arguments[1];
                  if (
                    !t.isMemberExpression(callee) ||
                    !t.isIdentifier(callee.object, { name: "vi" }) ||
                    !t.isIdentifier(callee.property, { name: "mock" }) ||
                    !t.isStringLiteral(node.arguments[0], { value: "react-native-unistyles" }) ||
                    !factory ||
                    factory._wrapped
                  )
                    return;
                  const wrapped = t.arrowFunctionExpression(
                    [t.restElement(t.identifier("args"))],
                    t.callExpression(
                      t.memberExpression(
                        t.callExpression(t.import(), [
                          t.stringLiteral("@lyre-test/unistyles-breakpoints"),
                        ]),
                        t.identifier("then"),
                      ),
                      [
                        t.arrowFunctionExpression(
                          [t.identifier("m")],
                          t.callExpression(
                            t.memberExpression(
                              t.callExpression(
                                t.memberExpression(
                                  t.identifier("Promise"),
                                  t.identifier("resolve"),
                                ),
                                [
                                  t.callExpression(factory, [
                                    t.spreadElement(t.identifier("args")),
                                  ]),
                                ],
                              ),
                              t.identifier("then"),
                            ),
                            [
                              t.memberExpression(
                                t.identifier("m"),
                                t.identifier("withBreakpointResolution"),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  );
                  wrapped._wrapped = true;
                  node.arguments[1] = wrapped;
                },
              },
            }),
          ],
          sourceMaps: true,
        });
        if (result?.code) return { code: result.code, map: result.map };
      },
    },
    {
      name: "reanimated-web-style-imports",
      transform(_source, id) {
        // Reanimated's excluded ESM module catches browser `require` failures and
        // leaves these helpers undefined. Import the real RN Web implementations
        // so browser tests exercise animations instead of silently disabling them.
        if (
          !/react-native-reanimated[/]lib[/]module[/]ReanimatedModule[/]js-reanimated[/]webUtils(?:\.web)?\.js$/.test(
            id.split("?")[0],
          )
        )
          return undefined;
        return {
          code: `export { default as createReactDOMStyle } from "react-native-web/dist/exports/StyleSheet/compiler/createReactDOMStyle";
export { createTransformValue, createTextShadowValue } from "react-native-web/dist/exports/StyleSheet/preprocess";`,
          map: null,
        };
      },
    },
    {
      name: "real-switch-worklets",
      enforce: "post",
      transform(code, id) {
        // The real Switch animates its track and thumb with Reanimated worklets. Without the
        // worklets transform the animated style never advances in the browser, so a checked switch
        // keeps its off colour.
        const filename = id.split("?")[0].replaceAll("\\", "/");
        if (!filename.endsWith("/src/components/ui/switch.tsx")) return undefined;
        const result = transformSync(code, {
          filename,
          babelrc: false,
          configFile: false,
          plugins: [worklets],
          sourceMaps: true,
        });
        return result?.code ? { code: result.code, map: result.map } : undefined;
      },
    },
    {
      name: "compile-react-components",
      enforce: "pre",
      transform(source, id) {
        // Exercise compiler-sensitive labels, overlay lifetime and timeline row revisions in the same
        // form as Expo.
        const usageComponent = id.includes("/src/usage/") && id.endsWith(".tsx");
        const overlayLayer = id.endsWith("/src/lib/overlay-root.ts");
        const streamRow = id.endsWith("/src/agent-stream/stream-row.tsx");
        if ((!usageComponent && !overlayLayer && !streamRow) || id.includes(".test.")) return;
        const result = transformSync(source, {
          filename: id,
          babelrc: false,
          configFile: false,
          parserOpts: { plugins: ["typescript", "jsx"] },
          plugins: [["babel-plugin-react-compiler", { target: "19" }]],
          sourceMaps: true,
        });
        if (result?.code) return { code: result.code, map: result.map };
      },
    },
    {
      name: "bundle-i18n-resources",
      // Metro resolves literal requires lazily. Vite's TS transform leaves them
      // to Node, which cannot resolve the resource modules. Bundle this boundary
      // so unit and browser consumers exercise the same deferred module loading.
      async transform(_source, id) {
        if (path.resolve(id) !== path.resolve(__dirname, "src/i18n/i18next.ts")) return;
        const result = await build({
          entryPoints: [id],
          bundle: true,
          format: "esm",
          platform: "neutral",
          external: ["i18next", "react-i18next"],
          write: false,
        });
        return { code: result.outputFiles[0].text, map: null };
      },
    },
    {
      name: "expo-import-meta-registry",
      enforce: "pre",
      transform(source, id) {
        if (!id.split("?")[0].replaceAll("\\", "/").endsWith("/expo/src/winter/runtime.ts")) return;
        // Expo's winter runtime uses a Metro require for its TypeScript registry; translate it
        // so unit tests that load Expo modules through Vite can resolve the module.
        return {
          code:
            "import { ImportMetaRegistry } from './ImportMetaRegistry';\n" +
            source.replace(
              "require('./ImportMetaRegistry').ImportMetaRegistry",
              "ImportMetaRegistry",
            ),
          map: null,
        };
      },
    },
  ],
  // Vitest 4.1.12 enforces Vite's fs.allow for browser `page.screenshot` paths. Keep the
  // workspace-root default and add the repository-root output/ directory the visual captures use,
  // plus the repository-root examples/ the file-reader suite loads as its sample documents.
  server: {
    fs: {
      allow: [
        searchForWorkspaceRoot(path.resolve(__dirname)),
        path.resolve(__dirname, "../../../output"),
        path.resolve(__dirname, "../../../examples"),
      ],
    },
  },
  test: {
    environment: "node",
    exclude: [...configDefaults.exclude, "e2e/**"],
    projects: [
      {
        extends: true,
        resolve: {
          alias: [
            // The sheet package ships untranspiled Flow that Node cannot parse, so the unit project
            // stubs it. Browser tests load the real sheet, which draws its modal and backdrop.
            {
              find: /^@gorhom\/bottom-sheet$/,
              replacement: path.resolve(__dirname, "test-stubs/gorhom-bottom-sheet.ts"),
            },
          ],
        },
        test: {
          name: "unit",
          environment: "node",
          include: [
            "src/**/*.{test,spec}.{ts,tsx}",
            "modules/**/*.{test,spec}.{ts,tsx}",
            "plugins/**/*.{test,spec}.{ts,tsx}",
            "native-release-version.test.ts",
            "app.config.test.ts",
            "vitest-environment.test.ts",
            "android-markdown-keep-rules.test.ts",
          ],
          setupFiles: [path.resolve(__dirname, "vitest.setup.ts")],
          exclude: [...configDefaults.exclude, "e2e/**", "src/**/*.browser.{test,spec}.{ts,tsx}"],
          // Ships untranspiled Flow/ESM that Node cannot load directly.
          server: { deps: { inline: ["@floating-ui/react-native"] } },
        },
      },
      {
        extends: true,
        resolve: {
          alias: [
            {
              find: /^@(?:getpaseo|lyre)\/plugin\/client\/terminal-appearance$/,
              replacement: path.resolve(
                __dirname,
                "src/features/workspaces/terminal-appearance/extension/index.ts",
              ),
            },
            // Bundled add-ons import the plugin SDK by its Amble name; resolve it to source.
            {
              find: /^@lyre\/plugin$/,
              replacement: path.resolve(__dirname, "../plugin/src/index.ts"),
            },
            {
              find: /^@lyre\/plugin\/(.+)$/,
              replacement: `${path.resolve(__dirname, "../plugin/src")}/$1`,
            },
            // The app renders LegendList on native only, from the patched native build. Browser
            // tests render that build too, instead of the package's separate web build. Unit tests
            // load it outside Vite, where its react-native import would miss the web alias.
            {
              find: /^@legendapp\/list\/react-native$/,
              replacement: path.resolve(rootNodeModules, "@legendapp/list/react-native.mjs"),
            },
          ],
        },
        test: {
          name: "browser",
          fileParallelism: false,
          include: ["src/**/*.browser.{test,spec}.{ts,tsx}"],
          setupFiles: [path.resolve(__dirname, "vitest.browser.setup.ts")],
          browser: {
            enabled: true,
            // Vitest's default API port (63315) falls inside a Windows reserved TCP range on
            // many machines and fails with EACCES. Override with VITEST_BROWSER_PORT; Windows
            // defaults to a port outside the reserved ranges. Other platforms keep Vitest's default.
            ...(process.env.VITEST_BROWSER_PORT || process.platform === "win32"
              ? { api: { port: Number(process.env.VITEST_BROWSER_PORT) || 51789 } }
              : {}),
            provider: playwright({
              launchOptions: {
                args: [
                  // Exercise real WebGL glyph rendering on GPU-less CI runners.
                  "--enable-unsafe-swiftshader",
                ],
              },
            }),
            // Node-side fixtures the browser tests call through `commands.*`.
            commands: {
              pdfFrameState,
              officeLayoutFrameState,
              officeLayoutScrollThenReading,
              officeLayoutPlayAudio,
              startMcpAppsFixture,
              stopMcpAppsFixture,
              interactMcpApp,
              inspectMcpApp,
              inspectMcpAppAppearance,
              startMcpNetworkProbe,
              stopMcpNetworkProbe,
              runMcpNavigationAttack,
              startConversationMcpFixture,
              stopConversationMcpFixture,
              inspectConversationMcp,
              conversationMcpMethods,
            },
            headless: true,
            viewport: { width: 1280, height: 800 },
            connectTimeout: 180_000,
            instances: [{ browser: "chromium" }],
            screenshotDirectory: ".vitest-screenshots",
          },
          globalSetup: path.resolve(__dirname, "src/runtime/websocket-test-global-setup.ts"),
        },
      },
    ],
    /**
     * Expo pulls in native tooling (xcode, etc.) that executes files relying on `process.send`.
     * Vitest's default worker pool uses worker_threads, which intentionally stub that API and
     * immediately throw `Unexpected call to process.send`. Running the suite in forked processes
     * keeps `process.send` intact so the app tests can boot before hitting the intentional failures.
     */
    pool: "forks",
    // On 4-CPU CI runners, capping unit tests at 2 workers leaves half the machine idle.
    // Browser shards set fileParallelism: false and manage their own concurrency in run-tests.mjs.
    maxWorkers: process.env.CI ? "100%" : 2,
    server: {
      deps: {
        fallbackCJS: true,
        inline: [
          "react-native-enriched-markdown",
          "zustand",
          "@tanstack/react-query",
          "react-native-web",
          "react-native-reanimated",
          "react-native-worklets",
          "react-native-gesture-handler",
          "react-native-keyboard-controller",
        ],
      },
    },
  },
  // Reanimated and gesture-handler pick platform files by extension
  // (e.g. `GestureHandlerRootView.web.js`). Vite's optimizer does not apply `resolve.extensions`,
  // so it scans the native files and dies on imports react-native-web has no answer for.
  // Unbundled, the same imports go through the resolver below and land on the web files.
  optimizeDeps: {
    // Bundled add-ons import the plugin SDK's `declare const` surface, which has no runtime export
    // for esbuild's dependency scan. Those tests mock the SDK, so keep them out of the scan; one
    // failed scan makes Vite skip pre-bundling and every browser test then fails to import React.
    entries: [
      "src/**/*.browser.{test,spec}.{ts,tsx}",
      "!src/features/plugin-inventory/extensions/**",
      "!src/features/account-billing/teams-people/people.browser.test.tsx",
      "!src/features/workspaces/terminal-appearance/settings.browser.test.tsx",
      "!src/screens/teams-pagination.browser.test.tsx",
    ],
    // Expo's public navigation barrel also loads screens. Match Metro's web-first resolution
    // while optimizing its CJS dependencies, including DebugContainer.web.js.
    esbuildOptions: {
      resolveExtensions: [
        ".web.js",
        ".web.jsx",
        ".web.ts",
        ".web.tsx",
        ".js",
        ".jsx",
        ".ts",
        ".tsx",
        ".json",
      ],
    },
    // Bundle the CJS dependencies of the excluded gesture-handler package for the browser.
    include: [
      "react/jsx-runtime",
      "react/compiler-runtime",
      "expo-router/react-navigation",
      // Reached only through screens the dependency scan does not enter; discovering it mid-run
      // re-optimizes and reloads the page, which fails that file's import.
      "@react-navigation/native",
      "@testing-library/react",
      "@tanstack/react-query",
      "@tanstack/react-virtual",
      "@legendapp/list/react-native",
      "@react-native/normalize-colors",
      "react-native-web/dist/exports/StyleSheet/compiler/createReactDOMStyle",
      "react-native-web/dist/exports/StyleSheet/preprocess",
      "inline-style-prefixer/lib/createPrefixer",
      "inline-style-prefixer/lib/plugins/crossFade",
      "inline-style-prefixer/lib/plugins/imageSet",
      "react-i18next",
      "i18next",
      "@marijn/find-cluster-break",
      "tiny-invariant",
      "react/jsx-dev-runtime",
      "react-native-gesture-handler > hoist-non-react-statics",
      "react-native-gesture-handler > invariant",
      // Loaded by the reanimated-web-style-helpers plugin, which the dependency scan does not see.
      "react-native-web/dist/exports/StyleSheet/compiler/createReactDOMStyle",
      "react-native-web/dist/exports/StyleSheet/preprocess",
      // Dynamically imported by the excluded react-native-enriched-markdown package;
      // pre-optimizing avoids mid-suite Vite re-optimization invalidating browser imports.
      "katex",
    ],
    exclude: [
      // Render shipped Lucide icons in scoped browser appearance tests. Prebundling bakes the
      // global null `react-native-svg` stub into Lucide's renderer, so a test's own svg mock
      // never reaches the icons and every icon draws nothing.
      "lucide-react-native",
      "react-native-enriched-markdown",
      "react-native-reanimated",
      "react-native-gesture-handler",
      "react-native-keyboard-controller",
    ],
  },
  // babel-preset-expo compiles JSX with the automatic runtime, so app modules don't import React.
  esbuild: { jsx: "automatic" },
  // The globals a React Native bundler defines, which esbuild is no longer there to supply for
  // the package excluded above.
  define: {
    "process.env.JEST_WORKER_ID": "undefined",
    __DEV__: "false",
    global: "globalThis",
  },
  resolve: {
    extensions: [
      ".web.mjs",
      ".web.js",
      ".web.mts",
      ".web.ts",
      ".web.jsx",
      ".web.tsx",
      ".mjs",
      ".js",
      ".mts",
      ".ts",
      ".jsx",
      ".tsx",
      ".json",
    ],
    alias: [
      {
        find: /^@getpaseo\/relay\/e2ee$/,
        replacement: path.resolve(__dirname, "../relay/src/e2ee.ts"),
      },
      {
        find: /^@getpaseo\/relay$/,
        replacement: path.resolve(__dirname, "../relay/src/index.ts"),
      },
      {
        find: /^@(?:getpaseo|lyre)\/plugin\/client\/terminal-appearance$/,
        replacement: path.resolve(
          __dirname,
          "src/features/workspaces/terminal-appearance/extension/index.ts",
        ),
      },
      // Bundled add-ons import the plugin SDK by its Amble name; resolve it to source.
      { find: /^@lyre\/plugin$/, replacement: path.resolve(__dirname, "../plugin/src/index.ts") },
      {
        find: /^@lyre\/plugin\/(.+)$/,
        replacement: `${path.resolve(__dirname, "../plugin/src")}/$1`,
      },
      { find: "@", replacement: path.resolve(__dirname, "src") },
      // Keep keyboard-controller's imports in Vite so native aliases and platform extensions apply.
      {
        find: /^react-native-keyboard-controller$/,
        replacement: path.resolve(
          resolvePackageEntry("react-native-keyboard-controller"),
          "lib/module/index.js",
        ),
      },
      // The CJS entry bypasses Vite's React Native alias and web-extension resolution.
      {
        find: /^react-native-gesture-handler$/,
        replacement: path.resolve(
          rootNodeModules,
          "react-native-gesture-handler/lib/module/index.js",
        ),
      },
      // Must precede the `react-native` alias: a string `find` matches by prefix, so this subpath
      // would otherwise resolve inside a react-native-web *file* and break the dependency scan.
      // Reanimated only imports it on the native path, which no test takes.
      {
        find: /^react-native\/Libraries\/Renderer\/shims\/ReactFabric$/,
        replacement: path.resolve(__dirname, "test-stubs/react-native-fabric-shim.ts"),
      },
      // The CJS entry requires the real react-native, whose Flow sources do not parse.
      {
        find: /^@floating-ui\/react-native$/,
        replacement: path.resolve(
          rootNodeModules,
          "@floating-ui/react-native/dist/floating-ui.react-native.esm.js",
        ),
      },
      // Point to react-native-web's ESM build so Vite can transform its imports and apply the
      // react alias below (the CJS build uses require('react') which bypasses
      // Vite alias resolution). The stub re-exports it and adds what web lacks.
      {
        find: "react-native",
        replacement: path.resolve(__dirname, "test-stubs/react-native.mjs"),
      },
      { find: "react", replacement: resolvePackageEntry("react") },
      {
        find: "react-dom",
        replacement: resolvePackageEntry("react-dom"),
      },
      {
        find: /^@xterm\/addon-ligatures\/lib\/addon-ligatures\.mjs$/,
        replacement: path.resolve(__dirname, "test-stubs/xterm-addon-ligatures.ts"),
      },
      {
        find: /^@xterm\/addon-ligatures$/,
        replacement: path.resolve(__dirname, "test-stubs/xterm-addon-ligatures.ts"),
      },
      {
        find: /^@lyre-test\/unistyles-breakpoints$/,
        replacement: path.resolve(__dirname, "test-stubs/unistyles-breakpoint-mock.ts"),
      },
      {
        find: /^react-native-unistyles$/,
        replacement: path.resolve(__dirname, "test-stubs/react-native-unistyles.ts"),
      },
      {
        find: /^react-native-svg$/,
        replacement: path.resolve(__dirname, "test-stubs/react-native-svg.ts"),
      },
      // Both ship untranspiled Flow and fail to parse on import, which takes out any test that
      // mounts a menu surface.
      {
        find: /^react-native-safe-area-context$/,
        replacement: path.resolve(__dirname, "test-stubs/react-native-safe-area-context.ts"),
      },
      {
        find: /^react-native-reanimated\/scripts\/validate-worklets-version$/,
        replacement: path.resolve(__dirname, "test-stubs/reanimated-validate-worklets-version.ts"),
      },
      {
        find: /^expo-crypto$/,
        replacement: path.resolve(__dirname, "test-stubs/expo-crypto.ts"),
      },
      {
        find: /^expo-clipboard$/,
        replacement: path.resolve(__dirname, "test-stubs/expo-clipboard.ts"),
      },
      {
        find: /^expo-linking$/,
        replacement: path.resolve(__dirname, "test-stubs/expo-linking.ts"),
      },
      // No Node implementation: every call on the real module rejects, so a test
      // touching a persisted store drowns in unhandled rejections.
      {
        find: /^@react-native-async-storage\/async-storage$/,
        replacement: path.resolve(__dirname, "test-stubs/async-storage.ts"),
      },
    ],
  },
});
