import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
const manifest = read(join(root, "package.json"));
/** Reuse only the byte-equivalent locked standalone tool graph; never relink/install. */
export function requireTool(name) {
  if (!Object.hasOwn(manifest.devDependencies, name))
    throw new Error("AMBLE_AGENTS_TOOL_NOT_DECLARED");
  let owner = root;
  if (!existsSync(join(root, "node_modules", name, "package.json"))) {
    owner = resolve(root, "../vscode");
    const own = read(join(root, "package-lock.json"));
    const peer = read(join(owner, "package-lock.json"));
    const nonroot = (lock) =>
      Object.fromEntries(Object.entries(lock.packages).filter(([key]) => key));
    if (
      JSON.stringify(nonroot(own)) !== JSON.stringify(nonroot(peer)) ||
      JSON.stringify(own.packages[""].devDependencies) !==
        JSON.stringify(peer.packages[""].devDependencies)
    )
      throw new Error("AMBLE_AGENTS_TOOL_GRAPH_MISMATCH");
  }
  const require = createRequire(join(owner, "package.json"));
  const actual = read(join(owner, "node_modules", name, "package.json"));
  if (actual.version !== manifest.devDependencies[name])
    throw new Error("AMBLE_AGENTS_TOOL_VERSION_MISMATCH");
  return { require, module: require(name), resolve: () => require.resolve(name) };
}
