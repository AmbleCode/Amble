const fs = require("node:fs");
const path = require("node:path");

function contains(directory, target) {
  const relative = path.relative(directory, target);
  return (
    relative === "" ||
    (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`))
  );
}

// Metro's file map must include the real targets of links, even during export.
// Include only the dependency tree (or a linked package), never its checkout.
function dependencyRoot(target) {
  let root = target;
  for (let current = target; path.dirname(current) !== current; current = path.dirname(current)) {
    if (path.basename(current) === "node_modules") root = current;
  }
  return root;
}

// The same package can be reached through a prepared-tree junction and its
// physical path. Metro assigns module identities by path, so normalize resolved
// files before they enter the graph. Duplicate React contexts otherwise split
// providers from consumers, as well as increasing the exported bundle size.
function canonicalMetroResolution(resolution) {
  if (resolution.type === "sourceFile") {
    const file = resolution.filePath;
    // Expo owns these generated modules; the export inventory classifies them.
    if (file.startsWith("\0")) return resolution;
    const context = /\?ctx=[a-f0-9]{40}$/.exec(file);
    const physical = context
      ? fs.realpathSync(file.slice(0, context.index)) + context[0]
      : fs.realpathSync(file);
    return physical === file ? resolution : { ...resolution, filePath: physical };
  }
  if (resolution.type === "assetFiles") {
    return { ...resolution, filePaths: resolution.filePaths.map((file) => fs.realpathSync(file)) };
  }
  return resolution;
}

function linkedDependencyWatchFolders(nodeModulesPaths, watchFolders) {
  const additional = new Set();
  function inspect(candidate) {
    let target;
    try {
      target = fs.realpathSync(candidate);
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    if (![...watchFolders, ...additional].some((root) => contains(root, target))) {
      additional.add(dependencyRoot(target));
    }
  }
  function scan(directory, scoped = false) {
    let entries;
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    inspect(directory);
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const candidate = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) inspect(candidate);
      if (
        !scoped &&
        entry.name.startsWith("@") &&
        (entry.isDirectory() || entry.isSymbolicLink())
      ) {
        scan(candidate, true);
      }
    }
  }
  for (const directory of nodeModulesPaths) scan(directory);
  return additional.size ? [...watchFolders, ...additional] : watchFolders;
}

module.exports = { linkedDependencyWatchFolders, canonicalMetroResolution };
