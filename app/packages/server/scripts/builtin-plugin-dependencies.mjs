import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";

// Built-ins compile from physical resources after installation. Keep this small
// Windows-launch dependency closure beside its owning plugin, including licenses.
// These versions are already installed by the foundation lock; no install runs.
const versions = new Map([
  ["cross-spawn", "7.1.2"],
  ["path-key", "3.1.1"],
  ["shebang-command", "2.0.0"],
  ["shebang-regex", "3.0.0"],
  ["which", "2.0.2"],
  ["isexe", "2.0.0"],
]);

export function stageBuiltinPluginDependencies({ serverPackagePath, targetDirectory }) {
  const modules = path.join(targetDirectory, "claude-code-mods", "node_modules");
  if (existsSync(modules)) throw new Error("Built-in dependency destination must be fresh");
  const queue = [["cross-spawn", serverPackagePath]];
  const packages = new Map();
  while (queue.length) {
    const [name, parent] = queue.shift();
    if (!versions.has(name)) throw new Error(`Unreviewed built-in dependency: ${name}`);
    const manifest = createRequire(parent).resolve(`${name}/package.json`);
    const metadata = JSON.parse(readFileSync(manifest, "utf8"));
    if (metadata.name !== name || metadata.version !== versions.get(name))
      throw new Error(`Built-in dependency differs from qualified lock: ${name}`);
    if (packages.has(name)) {
      if (packages.get(name).manifest !== manifest)
        throw new Error("Ambiguous built-in dependency");
      continue;
    }
    packages.set(name, { manifest, version: metadata.version });
    for (const dependency of Object.keys(metadata.dependencies ?? {}))
      queue.push([dependency, manifest]);
    if (Object.keys(metadata.optionalDependencies ?? {}).length)
      throw new Error("Optional built-in dependencies require review");
  }
  if (packages.size !== versions.size) throw new Error("Built-in dependency closure changed");
  const files = [];
  for (const [name, { manifest }] of packages) {
    const sourceRoot = path.dirname(manifest);
    function copy(relative = "") {
      const source = path.join(sourceRoot, relative);
      const target = path.join(modules, name, relative);
      const stat = lstatSync(source);
      if (stat.isSymbolicLink())
        throw new Error("Built-in dependencies must contain regular files");
      if (stat.isDirectory()) {
        mkdirSync(target, { recursive: true });
        for (const child of readdirSync(source).sort()) copy(path.join(relative, child));
      } else if (stat.isFile()) {
        const bytes = readFileSync(source);
        copyFileSync(source, target);
        if (!readFileSync(target).equals(bytes))
          throw new Error("Built-in dependency copy differs");
        files.push({
          path: path.join(name, relative).replaceAll("\\", "/"),
          bytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        });
      } else throw new Error("Unsupported built-in dependency entry");
    }
    copy();
  }
  return {
    packages: [...packages].map(([name, value]) => ({ name, version: value.version })),
    files,
  };
}
