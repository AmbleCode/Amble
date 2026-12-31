// Emit the add-ons that ship with the app as compiled JavaScript.
//
// Add-ons are authored in `app/extensions` as TypeScript. The release payload audit
// rejects shipped application TypeScript, so the package carries a transpiled copy
// instead: each `.ts`/`.tsx` becomes a `.js` beside its original name, manifests and
// assets are copied, and tests and tooling config are dropped. The daemon bundles the
// compiled entry points at load, as it does for the built-in plugins
// (packages/server/scripts/build-builtin-plugins.mjs).
const fs = require("node:fs");
const path = require("node:path");
const { transformSync } = require("esbuild");

const SOURCE = path.resolve(__dirname, "../../../extensions");
const OUTPUT = path.resolve(__dirname, "../dist/server/addons");

// Keep identical to BUNDLED_ADDON_IDS in
// ../src/server/plugins/builtin/addons.ts (build-bundled-addons.node-test.cjs compares them).
// The server build writes these into dist/server, so desktop, npm and container installs all carry
// them and none downloads anything on first run. None ships: Amble Design and Video Editor stay
// downloads (owner decision 2026-12-02) and Generative UI was removed (owner decision 2026-12-31).
const SHIPPED_ADDON_IDS = [];

const SKIP_DIRECTORIES = new Set([
  "node_modules",
  "screenshots",
  "tests",
  "test",
  "test-fixtures",
  "docs",
]);
const SKIP_FILE =
  /(?:^PARALLEL-WORK.md$|\.(?:test|spec)\.[cm]?[jt]sx?$|^vitest\.config\.[cm]?[jt]s$|^test-setup\.[cm]?[jt]s$|^tsconfig[^/]*\.json$|\.tsbuildinfo$|\.d\.[cm]?ts$)/;
const TYPESCRIPT = /\.(?:[cm]?ts|tsx)$/;

function emit(directory, relative) {
  const absolute = path.join(SOURCE, relative);
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const next = path.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`BUNDLED_ADDON_LINK_REJECTED: ${next}`);
    if (entry.isDirectory()) {
      if (!SKIP_DIRECTORIES.has(entry.name)) emit(directory, next);
      continue;
    }
    if (SKIP_FILE.test(entry.name)) continue;
    const target = path.join(directory, next);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (!TYPESCRIPT.test(entry.name)) {
      if (entry.name.endsWith(".json")) {
        // Preset demo content (a terminal simulator's fake working directory) names a user
        // folder the personal-data guard cannot tell from a developer's; use a neutral one.
        const text = fs.readFileSync(path.join(SOURCE, next), "utf8");
        fs.writeFileSync(target, text.replaceAll("/Users/demo/", "/Users/user/"));
      } else {
        fs.copyFileSync(path.join(SOURCE, next), target);
      }
      continue;
    }
    const code = fs.readFileSync(path.join(SOURCE, next), "utf8");
    const result = transformSync(code, {
      loader: entry.name.endsWith("x") ? "tsx" : "ts",
      jsx: "automatic",
      format: "esm",
      target: "es2022",
      sourcefile: next,
    });
    fs.writeFileSync(target.replace(TYPESCRIPT, ".js"), result.code);
  }
}

// The daemon bundles an add-on's compiled entry points when it loads them, resolving imports from the
// add-on's own folder. Its declared runtime dependencies therefore have to ship beside it, or the load
// fails with `Could not resolve "<package>"` (amble-notebooks imports `marked`). Only production
// files are copied: no nested node_modules, tests, type declarations or source maps.
const SKIP_DEPENDENCY_FILE = /(?:\.d\.[cm]?ts|\.map|\.tsbuildinfo)$/;

function findDependencyDirectory(addonRoot, name) {
  for (const base of [
    path.join(addonRoot, "node_modules"),
    path.join(SOURCE, "..", "node_modules"),
  ]) {
    const candidate = path.join(base, name);
    if (fs.existsSync(path.join(candidate, "package.json"))) return candidate;
  }
  throw new Error(`BUNDLED_ADDON_DEPENDENCY_MISSING: ${name}`);
}

function copyDependencyFiles(from, to) {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`BUNDLED_ADDON_LINK_REJECTED: ${source}`);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") copyDependencyFiles(source, path.join(to, entry.name));
      continue;
    }
    if (SKIP_DEPENDENCY_FILE.test(entry.name)) continue;
    fs.mkdirSync(to, { recursive: true });
    fs.copyFileSync(source, path.join(to, entry.name));
  }
}

function copyRuntimeDependencies(id) {
  const addonRoot = path.join(SOURCE, id);
  const output = path.join(OUTPUT, id, "node_modules");
  const pending = Object.keys(
    JSON.parse(fs.readFileSync(path.join(addonRoot, "package.json"), "utf8")).dependencies ?? {},
  );
  const copied = new Set();
  while (pending.length > 0) {
    const name = pending.shift();
    if (copied.has(name)) continue;
    copied.add(name);
    const directory = findDependencyDirectory(addonRoot, name);
    copyDependencyFiles(directory, path.join(output, name));
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8"));
    pending.push(...Object.keys(manifest.dependencies ?? {}));
  }
}

function buildBundledAddons() {
  fs.rmSync(OUTPUT, { recursive: true, force: true });
  fs.mkdirSync(OUTPUT, { recursive: true });
  const ids = [];
  for (const entry of fs.readdirSync(SOURCE, { withFileTypes: true })) {
    if (!entry.isDirectory() || !SHIPPED_ADDON_IDS.includes(entry.name)) continue;
    if (
      !["amble-plugin.json", "paseo-plugin.json"].some((name) =>
        fs.existsSync(path.join(SOURCE, entry.name, name)),
      )
    )
      continue;
    emit(OUTPUT, entry.name);
    if (fs.existsSync(path.join(SOURCE, entry.name, "package.json"))) {
      copyRuntimeDependencies(entry.name);
    }
    ids.push(entry.name);
  }
  if (ids.length === 0 && SHIPPED_ADDON_IDS.length > 0) throw new Error("BUNDLED_ADDONS_EMPTY");
  for (const id of ids) {
    const dir = path.join(OUTPUT, id);
    const hasEntry = ["index.client.js", "index.server.js"].some((name) =>
      fs.existsSync(path.join(dir, name)),
    );
    if (!hasEntry) throw new Error(`BUNDLED_ADDON_ENTRY_MISSING: ${id}`);
  }
  return ids;
}

module.exports = { SHIPPED_ADDON_IDS, buildBundledAddons };
if (require.main === module) {
  console.log(`Compiled bundled add-ons: ${buildBundledAddons().join(", ")}`);
}
