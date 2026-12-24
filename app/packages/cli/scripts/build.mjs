// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Bundles @amble/cli into thin ESM entrypoints plus lazy code-split command chunks.
// Keeps @amble/server/daemon-files bundled for zero-Zod thin RPC startup while leaving
// @amble/server and its heavy subpaths external so daemon spawning and heavy commands
// resolve from the installed @amble/server package.

import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const defaultOutDir = path.join(packageRoot, "dist");

const externalServerExceptDaemonFiles = {
  name: "external-server-except-daemon-files",
  setup(buildContext) {
    buildContext.onResolve({ filter: /^@amble\/server(\/.*)?$/ }, (args) => {
      // Bundle the small startup helpers: daemon-files is needed by every thin client,
      // and product-env is one pure module the entry point calls before dispatch.
      if (
        args.path === "@amble/server/daemon-files" ||
        args.path === "@amble/server/product-env"
      ) {
        return null;
      }
      return { path: args.path, external: true };
    });
  },
};

/**
 * Bundles `@amble/cli` into thin ESM entrypoints and shared lazy command chunks.
 */
export async function buildCli(options = {}) {
  const outDir = options.outDir ?? defaultOutDir;
  const minify = options.minify ?? true;
  const clean = options.clean ?? true;
  const pkg = JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8"));

  if (clean) {
    await rm(outDir, { recursive: true, force: true });
  }

  await build({
    entryPoints: {
      index: path.join(packageRoot, "src/index.ts"),
      // Electron imports runCli to supply its own argv and handle the exit code.
      run: path.join(packageRoot, "src/run.ts"),
    },
    outdir: outDir,
    bundle: true,
    splitting: true,
    format: "esm",
    minify,
    platform: "node",
    target: "node22",
    ...(options.conditions ? { conditions: options.conditions } : {}),
    chunkNames: "chunks/[name]-[hash]",
    define: {
      __AMBLE_CLI_VERSION__: JSON.stringify(pkg.version),
    },
    external: [
      // Optional native addons probed by `ws` at runtime.
      "bufferutil",
      "utf-8-validate",
    ],
    plugins: [externalServerExceptDaemonFiles],
    // Bundled CommonJS dependencies (`commander`, `ws`) call require() for Node built-ins.
    banner: {
      js: 'import { createRequire as __ambleCliCreateRequire } from "node:module"; const require = __ambleCliCreateRequire(import.meta.url);',
    },
    logLevel: "warning",
  });

  return { entrypoint: path.join(outDir, "index.js"), outDir };
}

const isMain =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  await buildCli();
}
