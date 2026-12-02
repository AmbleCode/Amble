// Emit the built-in plugins the daemon loads at startup.
//
// The plugins are authored as TypeScript in the `@getpaseo/builtin-plugins`
// workspace and compiled here into dist/server/builtin-plugins. The daemon still
// bundles each entry point with esbuild at load (src/server/plugins/compiler.ts),
// so the output keeps the authored `client/`, `server/` and `shared/` layout and
// the relative `.js` specifiers.
//
// JavaScript, not a copy of the sources: the desktop packager excludes every
// `@getpaseo` TypeScript file from the asar
// (packages/desktop/electron-builder.yml), so a TypeScript payload reaches an
// installed host with its entry points deleted and all nine built-in plugins fail
// to start with "Plugin entry points are missing".
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stageBuiltinPluginDependencies } from "./builtin-plugin-dependencies.mjs";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.resolve(packageRoot, "..", "..", "plugins");
const target = path.join(packageRoot, "dist/server/builtin-plugins");

rmSync(target, { recursive: true, force: true });

const tsc = createRequire(import.meta.url).resolve("typescript/lib/tsc.js");
const compiled = spawnSync(
  process.execPath,
  [tsc, "-p", path.join(source, "tsconfig.build.json")],
  { cwd: packageRoot, stdio: "inherit" },
);
if (compiled.status !== 0) {
  throw new Error(
    `Failed to compile the built-in plugins from ${source}. Restore the workspace install (npm ci) and retry.`,
  );
}

// Icons, manifests and the workspace config are runtime inputs beside the
// compiled entry points. The workspace config travels with them because the plugin
// compiler resolves module specifiers with the nearest tsconfig it finds
// (src/server/plugins/compiler-imports.ts).
mkdirSync(target, { recursive: true });
cpSync(source, target, {
  recursive: true,
  filter: (from) => {
    const relative = path.relative(source, from);
    if (!relative) return true;
    const segments = relative.split(path.sep);
    if (segments.includes("node_modules")) return false;
    if (
      segments.some(
        (segment) => segment === "test" || segment === "tests" || segment === "test-fixtures",
      )
    )
      return false;
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(relative)) return false;
    if (relative === "tsconfig.build.json" || relative.endsWith(".tsbuildinfo")) return false;
    // The compiled output already sits beside each source file; copying the
    // sources would shadow a rebuild with the TypeScript the packager removes.
    return relative.endsWith(".d.ts") || !/\.[cm]?tsx?$/.test(relative);
  },
});

stageBuiltinPluginDependencies({
  serverPackagePath: path.join(packageRoot, "package.json"),
  targetDirectory: target,
});
