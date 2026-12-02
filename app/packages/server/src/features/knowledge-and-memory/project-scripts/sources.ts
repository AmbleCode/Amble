import { object, yaml, type ScriptMetadataReader } from "./metadata.js";
import {
  commandText,
  validScriptName,
  type PackageRunner,
  type ProjectScriptEntries,
} from "./commands.js";
import { collectTaskRunners } from "./task-runners.js";
export type { ProjectScriptEntries, PackageRunner } from "./commands.js";

export function packageRunner(
  metadata: Record<string, unknown>,
  exists: (name: string) => boolean,
  fallback: PackageRunner = "npm",
): PackageRunner {
  const declared =
    typeof metadata.packageManager === "string" ? metadata.packageManager.split("@")[0] : "";
  if (["npm", "pnpm", "yarn", "bun"].includes(declared!)) return declared as PackageRunner;
  for (const [marker, runner] of [
    ["pnpm-lock.yaml", "pnpm"],
    ["yarn.lock", "yarn"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
    ["package-lock.json", "npm"],
  ] as const) {
    if (exists(marker)) return runner;
  }
  return fallback;
}

/** Directory paths are validated by workspace discovery before interpolation. */
export function runnerPrefix(runner: PackageRunner, directory = ""): string {
  if (!directory) return runner;
  let flag = "--cwd";
  if (runner === "npm") flag = "--prefix";
  if (runner === "pnpm") flag = "--dir";
  return `${runner} ${flag} "${directory}"`;
}

export function packageScripts(
  metadata: Record<string, unknown>,
  runner: PackageRunner,
  directory = "",
): ProjectScriptEntries {
  const scripts: ProjectScriptEntries = Object.create(null);
  for (const [name, command] of Object.entries(object(metadata.scripts))) {
    if (validScriptName(name) && commandText(command))
      scripts[directory ? `${directory}:${name}` : name] = {
        command: `${runnerPrefix(runner, directory)} run ${name}`,
      };
  }
  return scripts;
}

function fileInterpreter(extension: string, platform: NodeJS.Platform): string {
  if (extension === "sh") return "bash";
  if (extension === "ps1")
    return platform === "win32" ? "powershell -NoProfile -File" : "pwsh -NoProfile -File";
  if (extension === "py") return "python";
  return "";
}

function launchFiles(
  reader: ScriptMetadataReader,
  platform: NodeJS.Platform,
  scripts: ProjectScriptEntries,
): void {
  for (const directory of ["", "scripts/", "bin/"]) {
    for (const name of ["dev", "start", "serve", "run"]) {
      for (const extension of ["sh", "ps1", "cmd", "bat", "py"]) {
        if ((extension === "cmd" || extension === "bat") && platform !== "win32") continue;
        const file = `${directory}${name}.${extension}`;
        if (reader.read(file) === null) continue;
        const executable = fileInterpreter(extension, platform);
        scripts[file] = { command: `${executable ? `${executable} ` : ""}"${file}"` };
      }
      const file = `${directory}${name}`;
      const interpreter = /^#![^\n]*\b(bash|sh|ruby|python3?|node)\b/.exec(
        reader.read(file) ?? "",
      )?.[1];
      if (interpreter) scripts[file] = { command: `${interpreter} "${file}"` };
    }
  }
}

function runtimeDefaults(reader: ScriptMetadataReader, scripts: ProjectScriptEntries): void {
  if (reader.read("manage.py") !== null)
    scripts["django:run"] = { command: "python manage.py runserver 127.0.0.1:8000" };
  if (reader.read("go.mod") !== null && reader.read("main.go") !== null)
    scripts["go:run"] = { command: "go run ." };
  if (reader.read("Cargo.toml") !== null && reader.read("src/main.rs") !== null)
    scripts["cargo:run"] = { command: "cargo run" };
  const compose = ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"].find(
    (name) => reader.read(name) !== null,
  );
  if (compose && Object.keys(object(yaml(reader.read(compose)).services)).length > 0)
    scripts["compose:up"] = { command: `docker compose -f ${compose} up` };
}

export function taskFileScripts(
  reader: ScriptMetadataReader,
  platform: NodeJS.Platform,
): ProjectScriptEntries {
  const scripts: ProjectScriptEntries = Object.create(null);
  collectTaskRunners(reader, platform, (source, name, command) => {
    if (validScriptName(name)) scripts[`${source}:${name}`] = { command };
  });
  launchFiles(reader, platform, scripts);
  runtimeDefaults(reader, scripts);
  return scripts;
}
