import {
  detectProjectReadiness,
  decideReadinessApply,
  READINESS_MARKERS,
  type ReadinessPackageJson,
} from "../../app-development/app-preview/index.js";
import type { ScriptMetadataReader } from "./metadata.js";
import type { ProjectScriptEntries, PackageRunner } from "./commands.js";
import { runnerPrefix } from "./sources.js";

function previewCommand(
  script: ProjectScriptEntries[string],
  runner: PackageRunner,
  directory: string,
  platform: NodeJS.Platform,
): ProjectScriptEntries[string] {
  let command = script.command.replace(
    /^(npm|pnpm|yarn|bun)(?= run )/,
    runnerPrefix(runner, directory),
  );
  if (runner !== "npm") command = command.replace(" -- ", " ");
  let port = script.port;
  if (directory && port !== undefined) {
    const flag = new RegExp(`(--(?:web-)?port) ${port}\\b`);
    if (flag.test(command)) {
      const variable = platform === "win32" ? "%AMBLE_PORT%" : "$AMBLE_PORT";
      command = command.replace(flag, `$1 ${variable}`);
      port = undefined;
    }
  }
  return { type: "service", ...(port === undefined ? {} : { port }), command };
}

function previewName(entries: ProjectScriptEntries, name: string, directory: string): string {
  const key = directory ? `${directory}:${name}` : name;
  if (!(key in entries)) return key;
  const base = directory ? `${directory}:amble-${name}` : `amble-${name}`;
  let candidate = base;
  let suffix = 2;
  while (candidate in entries) candidate = `${base}-${suffix++}`;
  return candidate;
}

export function addPackagePreview(
  reader: ScriptMetadataReader,
  metadata: Record<string, unknown>,
  entries: ProjectScriptEntries,
  runner: PackageRunner,
  directory: string,
  platform: NodeJS.Platform,
): void {
  const files = new Set<string>();
  const fileContents: Record<string, string> = {};
  const filePath = (name: string) => (directory ? `${directory}/${name}` : name);
  for (const name of ["package.json", ...READINESS_MARKERS]) {
    const contents = reader.read(filePath(name));
    if (contents !== null) {
      files.add(name);
      fileContents[name] = contents;
    }
  }
  for (const marker of [
    "pnpm-lock.yaml",
    "yarn.lock",
    "bun.lock",
    "bun.lockb",
    "package-lock.json",
  ])
    if (reader.exists(filePath(marker))) files.add(marker);
  // Use the existing confidence/blocker gate. A runnable command alone is not a preview.
  const decision = decideReadinessApply(
    detectProjectReadiness({ packageJson: metadata as ReadinessPackageJson, files, fileContents }),
  );
  if (decision.status !== "apply") return;
  for (const [name, script] of Object.entries(decision.scripts)) {
    if (script)
      entries[previewName(entries, name, directory)] = previewCommand(
        script,
        runner,
        directory,
        platform,
      );
  }
}
