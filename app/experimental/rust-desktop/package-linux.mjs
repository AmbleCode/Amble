// Run from the disposable packages/app/gpui directory after the JavaScript bundle exists.
// Builds the release client and writes a portable archive to the given directory.
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const outDir = path.resolve(process.argv[2]);
const project = process.cwd();
const binaryName = "react-native-gpui-amble-gpui";
const packageName = "amble-experimental-linux-x64";

execFileSync("cargo", ["build", "--locked", "--release", "--manifest-path", "desktop/Cargo.toml"], {
  stdio: "inherit",
  env: { ...process.env, RN_GPUI_PACKAGING: "1" },
});

const cli = path.join(project, "node_modules/@react-native-gpui/cli/src/package-desktop.js");
const { runtimeLibraries, targetProfileDir } = await import(pathToFileURL(cli).href);

const stage = mkdtempSync(path.join(os.tmpdir(), "amble-experimental-"));
const root = path.join(stage, packageName);
const binDir = path.join(root, "bin");
const libDir = path.join(root, "lib");
const resources = path.join(libDir, binaryName);
mkdirSync(binDir, { recursive: true });
mkdirSync(resources, { recursive: true });

const binary = path.join(binDir, binaryName);
cpSync(path.join(targetProfileDir(path.join(project, "desktop"), "release"), binaryName), binary);
execFileSync("strip", ["--strip-unneeded", binary], { stdio: "inherit" });
for (const library of runtimeLibraries(project, { os: "linux", arch: "x64", release: true })) {
  cpSync(library, path.join(libDir, path.basename(library)), { dereference: true });
}
cpSync("desktop/build/index.bundle", path.join(resources, "index.bundle"));
cpSync("desktop/build/assets/assets", path.join(resources, "assets"), { recursive: true });

const launcher = path.join(root, "amble-experimental");
writeFileSync(
  launcher,
  `#!/bin/sh\nset -eu\nexec "$(dirname -- "$(readlink -f -- "$0")")/bin/${binaryName}" "$@"\n`,
);
chmodSync(launcher, 0o755);

// A library that only resolves on the build machine would fail on any other one.
const linked = execFileSync("ldd", [binary], { encoding: "utf8" });
if (linked.includes("not found") || linked.includes(project)) {
  throw new Error(`The packaged client does not stand alone:\n${linked}`);
}

mkdirSync(outDir, { recursive: true });
execFileSync(
  "tar",
  ["-czf", path.join(outDir, `${packageName}.tar.gz`), "-C", stage, packageName],
  {
    stdio: "inherit",
  },
);
rmSync(stage, { recursive: true, force: true });
