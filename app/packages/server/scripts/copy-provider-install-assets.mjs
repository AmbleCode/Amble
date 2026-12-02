import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function copyProviderInstallAssets({
  packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
} = {}) {
  const source = path.join(packageRoot, "src/features/providers/provider-install");
  const target = path.join(packageRoot, "dist/server/features/providers/provider-install");
  const names = readdirSync(path.join(source, "assets"));
  if (
    names.sort().join(",") !==
    "claude.json,codex.json,copilot.json,omp.json,opencode-v1.json,opencode.json,pi.json"
  ) {
    throw new Error("Unexpected provider installation assets");
  }
  const helpers = readdirSync(path.join(source, "manifest"));
  if (helpers.sort().join(",") !== "index.d.mts,index.mjs") {
    throw new Error("Unexpected provider installation manifest helpers");
  }
  for (const [directory, files] of [
    ["assets", names],
    ["manifest", helpers],
  ]) {
    const destination = path.join(target, directory);
    rmSync(destination, { recursive: true, force: true });
    mkdirSync(destination, { recursive: true });
    for (const name of files)
      cpSync(path.join(source, directory, name), path.join(destination, name));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  copyProviderInstallAssets();
}
