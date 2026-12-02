import { json, projectScriptMetadata, type ScriptMetadataReader } from "./metadata.js";
import {
  packageRunner,
  packageScripts,
  taskFileScripts,
  type ProjectScriptEntries,
  type PackageRunner,
} from "./sources.js";
import { declaredWorkspacePaths } from "./workspaces.js";
import { addPackagePreview } from "./preview.js";
const MAX_DISCOVERED_SCRIPTS = 512;

function packageEntries(
  reader: ScriptMetadataReader,
  directory: string,
  inheritedRunner?: PackageRunner,
  allowPreview = true,
  platform: NodeJS.Platform = process.platform,
): { entries: ProjectScriptEntries; runner: PackageRunner; metadata: Record<string, unknown> } {
  const filePath = (name: string) => (directory ? `${directory}/${name}` : name);
  const metadata = json(reader.read(filePath("package.json")));
  const runner = packageRunner(metadata, (name) => reader.exists(filePath(name)), inheritedRunner);
  const entries = packageScripts(metadata, runner, directory);
  if (allowPreview && Object.keys(entries).length > 0)
    addPackagePreview(reader, metadata, entries, runner, directory, platform);
  return { entries, runner, metadata };
}

/** Read-only defaults for already authorized project roots. Callers own authorization and launch. */
export function discoverProjectScripts(
  root: string,
  options: {
    platform?: NodeJS.Platform;
    allowPreview?: boolean;
    reader?: ScriptMetadataReader;
  } = {},
): ProjectScriptEntries {
  const reader = options.reader ?? projectScriptMetadata(root);
  const platform = options.platform ?? process.platform;
  const { entries, runner, metadata } = packageEntries(
    reader,
    "",
    undefined,
    options.allowPreview,
    platform,
  );
  const result: ProjectScriptEntries = { ...taskFileScripts(reader, platform), ...entries };
  for (const directory of declaredWorkspacePaths(metadata, reader))
    Object.assign(
      result,
      packageEntries(reader, directory, runner, options.allowPreview, platform).entries,
    );
  // Keep previews reachable before bounding very large task catalogs.
  return Object.fromEntries(
    Object.entries(result)
      .sort(
        ([a, left], [b, right]) =>
          Number(right.type === "service") - Number(left.type === "service") || a.localeCompare(b),
      )
      .slice(0, MAX_DISCOVERED_SCRIPTS),
  );
}
