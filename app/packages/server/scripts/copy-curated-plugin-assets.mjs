import { cpSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The curated plugin list loads these JSON files at runtime with createRequire, which tsc does not
// follow, so the build copies them next to the compiled module.
const FILES = ["built-addons.json", "built-addon-icons.json"];

export function copyCuratedPluginAssets({
  packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
} = {}) {
  const source = path.join(packageRoot, "src/features/plugin-inventory/curated-plugins");
  const target = path.join(packageRoot, "dist/server/features/plugin-inventory/curated-plugins");
  mkdirSync(target, { recursive: true });
  for (const name of FILES) cpSync(path.join(source, name), path.join(target, name));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  copyCuratedPluginAssets();
}
