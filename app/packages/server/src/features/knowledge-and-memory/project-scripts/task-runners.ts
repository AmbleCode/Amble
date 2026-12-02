import { json, object, yaml, type ScriptMetadataReader } from "./metadata.js";
import { commandText, type ScriptCollector } from "./commands.js";

function makeTasks(
  reader: ScriptMetadataReader,
  platform: NodeJS.Platform,
  add: ScriptCollector,
): void {
  const names =
    platform === "win32"
      ? ["GNUmakefile", "Makefile", "makefile"]
      : ["GNUmakefile", "makefile", "Makefile"];
  const file = names.find((name) => reader.read(name) !== null);
  if (!file) return;
  for (const line of reader.read(file)!.split(/\r?\n/)) {
    const targets =
      /^([a-zA-Z0-9_][a-zA-Z0-9_ .-]*):(?![=:])/.exec(line)?.[1]?.trim().split(/\s+/) ?? [];
    for (const target of targets) add("make", target, `make -f ${file} -- ${target}`);
  }
}

function justPlatformAllowed(attributes: string, platform: NodeJS.Platform): boolean {
  const supported = [
    ["windows", platform === "win32"],
    ["unix", platform !== "win32"],
    ["linux", platform === "linux"],
    ["macos", platform === "darwin"],
  ] as const;
  return !supported.some(
    ([attribute, available]) => new RegExp(`\\b${attribute}\\b`).test(attributes) && !available,
  );
}

function justTasks(
  reader: ScriptMetadataReader,
  platform: NodeJS.Platform,
  add: ScriptCollector,
): void {
  const file = ["justfile", "Justfile", ".justfile"].find((name) => reader.read(name) !== null);
  if (!file) return;
  let attributes = "";
  for (const line of reader.read(file)!.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) {
      attributes += line;
      continue;
    }
    if (!line.trim() || line.startsWith("#")) continue;
    const name = /^([a-zA-Z][a-zA-Z0-9_-]*)\s*:(?!=)/.exec(line)?.[1];
    if (name && !/\bprivate\b/.test(attributes) && justPlatformAllowed(attributes, platform))
      add("just", name, `just --justfile ${file} ${name}`);
    if (!/^\s/.test(line)) attributes = "";
  }
}

function taskEligible(value: unknown, platform: NodeJS.Platform): boolean {
  const task = object(value);
  const required = object(task.requires).vars;
  if (task.internal === true || (Array.isArray(required) && required.length > 0)) return false;
  const os = platform === "win32" ? "windows" : platform;
  let arch: string = process.arch;
  if (arch === "x64") arch = "amd64";
  if (arch === "ia32") arch = "386";
  if (
    Array.isArray(task.platforms) &&
    !task.platforms.some((p) => p === os || p === `${os}/${arch}`)
  )
    return false;
  return commandText(value) || Boolean(task.cmds || task.cmd || task.deps);
}

function taskTasks(
  reader: ScriptMetadataReader,
  platform: NodeJS.Platform,
  add: ScriptCollector,
): void {
  const file = [
    "Taskfile.yml",
    "Taskfile.yaml",
    "taskfile.yml",
    "taskfile.yaml",
    "Taskfile.dist.yml",
    "Taskfile.dist.yaml",
  ].find((name) => reader.read(name) !== null);
  if (!file) return;
  for (const [name, value] of Object.entries(object(yaml(reader.read(file)).tasks)))
    if (taskEligible(value, platform)) add("task", name, `task --taskfile ${file} ${name}`);
}

function denoTasks(reader: ScriptMetadataReader, add: ScriptCollector): void {
  const file = ["deno.json", "deno.jsonc"].find((name) => reader.read(name) !== null);
  if (!file) return;
  for (const [name, value] of Object.entries(object(json(reader.read(file), true).tasks)))
    if (commandText(value) || commandText(object(value).command))
      add("deno", name, `deno task --config ${file} ${name}`);
}

function composerTasks(reader: ScriptMetadataReader, add: ScriptCollector): void {
  for (const [name, value] of Object.entries(object(json(reader.read("composer.json")).scripts)))
    if (commandText(value) || (Array.isArray(value) && value.some(commandText)))
      add("composer", name, `composer --no-interaction run-script ${name}`);
}

function procfileTasks(reader: ScriptMetadataReader, add: ScriptCollector): void {
  // Procfile.dev takes precedence over production definitions for local work.
  const contents = reader.read("Procfile.dev") ?? reader.read("Procfile");
  for (const line of contents?.split(/\r?\n/) ?? []) {
    const match = /^([a-zA-Z][a-zA-Z0-9_-]*):\s*(.+)$/.exec(line);
    if (match && commandText(match[2])) add("procfile", match[1]!, match[2]!.trim());
  }
}

export function collectTaskRunners(
  reader: ScriptMetadataReader,
  platform: NodeJS.Platform,
  add: ScriptCollector,
): void {
  makeTasks(reader, platform, add);
  justTasks(reader, platform, add);
  taskTasks(reader, platform, add);
  denoTasks(reader, add);
  composerTasks(reader, add);
  procfileTasks(reader, add);
}
