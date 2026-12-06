/**
 * Publish scripts (ADR-0324). Project files only suggest commands; the host runs the ones the
 * Owner saved (`owner-scripts.ts`).
 */
import type { PublishScript, PublishScriptSuggestion } from "@getpaseo/protocol/store-submission";
import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import {
  emptyOwnerPublishConfig,
  formatPublishCommand,
  MAX_OWNER_DESKTOP_SCRIPTS,
  MAX_OWNER_SCRIPTS,
  readCommandPin,
  type OwnerPublishConfig,
  type OwnerScript,
  type OwnerVersionBump,
} from "./owner-scripts.js";

export interface PublishScriptEnvironment {
  readTextFile(path: string): string | null;
  exists(path: string): boolean;
  join(...parts: string[]): string;
  run(
    command: string,
    args: string[],
    cwd?: string,
  ): Promise<{ ok: boolean; stdout: string; stderr: string }>;
  /** The Owner's saved scripts for this folder. Absent means none, so nothing runs. */
  ownerPublishConfig?(cwd: string): OwnerPublishConfig;
}

const DECLARATION_FILE = "amble.publish.json";

interface RawEntry {
  id: string;
  label: string;
  command: string;
  args: string[];
}

function parseEntries(raw: string): RawEntry[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const record = parsed as { scripts?: unknown };
  if (!Array.isArray(record.scripts)) return null;
  const entries: RawEntry[] = [];
  for (const item of record.scripts) {
    if (typeof item !== "object" || item === null) continue;
    const candidate = item as Record<string, unknown>;
    const id = typeof candidate.id === "string" ? candidate.id.trim() : "";
    const command = typeof candidate.command === "string" ? candidate.command.trim() : "";
    if (id.length === 0 || command.length === 0) continue;
    const args = Array.isArray(candidate.args)
      ? candidate.args.filter((value): value is string => typeof value === "string")
      : [];
    entries.push({
      id,
      label: typeof candidate.label === "string" && candidate.label.trim() ? candidate.label : id,
      command,
      args,
    });
  }
  return entries;
}

function entriesFromPackageJson(raw: string): RawEntry[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const declared = (parsed as { lyre?: { publish?: unknown } }).lyre?.publish;
  if (!Array.isArray(declared)) return null;
  return declared
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((id) => ({ id, label: id, command: "npm", args: ["run", id] }));
}

function projectEntries(env: PublishScriptEnvironment, cwd: string): RawEntry[] {
  const declaration = env.readTextFile(env.join(cwd, DECLARATION_FILE));
  const entries = declaration !== null ? parseEntries(declaration) : null;
  return (
    entries ?? entriesFromPackageJson(env.readTextFile(env.join(cwd, "package.json")) ?? "") ?? []
  );
}

function ownerConfig(env: PublishScriptEnvironment, cwd: string): OwnerPublishConfig {
  return env.ownerPublishConfig?.(cwd) ?? emptyOwnerPublishConfig();
}

function needsReview(
  env: PublishScriptEnvironment,
  cwd: string,
  saved: { program: string; pin: string | null },
): boolean {
  return readCommandPin(env, cwd, saved.program) !== saved.pin;
}

function wireScript(
  env: PublishScriptEnvironment,
  cwd: string,
  script: OwnerScript,
): PublishScript {
  return {
    id: script.id,
    label: script.label,
    command: formatPublishCommand(script.program, script.args),
    program: script.program,
    args: script.args,
    desktop: script.desktop,
    ...(needsReview(env, cwd, script) ? { needsReview: true } : {}),
  };
}

/** The scripts the Owner saved: the only ones that can run. */
export function listPublishScripts(env: PublishScriptEnvironment, cwd: string): PublishScript[] {
  return ownerConfig(env, cwd).scripts.map((script) => wireScript(env, cwd, script));
}

/** IDs the project selects for Desktop. Null when it selects none; invalid selections throw. */
function projectDesktopIds(env: PublishScriptEnvironment, cwd: string): string[] | null {
  const raw = env.readTextFile(env.join(cwd, DECLARATION_FILE));
  if (raw === null) return null;
  const invalid = () => {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      "The project's desktop commands are not configured correctly.",
      "Set desktop.scripts in amble.publish.json to a nonempty list of unique declared script IDs.",
    );
  };
  let declaration: Record<string, unknown>;
  try {
    declaration = JSON.parse(raw);
  } catch {
    return invalid();
  }
  if (!declaration || typeof declaration !== "object" || !("desktop" in declaration)) return null;
  const desktop = declaration.desktop;
  if (!desktop || typeof desktop !== "object" || Array.isArray(desktop)) return invalid();
  const ids = (desktop as Record<string, unknown>).scripts;
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > MAX_OWNER_DESKTOP_SCRIPTS ||
    ids.some((id) => typeof id !== "string" || !id.trim()) ||
    new Set(ids).size !== ids.length
  )
    return invalid();
  const declared = projectEntries(env, cwd);
  if (ids.some((id) => declared.filter((entry) => entry.id === id).length !== 1)) return invalid();
  return ids;
}

/**
 * The Desktop command group. The Owner's saved Desktop scripts; an empty list when the
 * project suggests Desktop commands that have not been added (nothing runs, and the
 * electron-builder path stays off); null keeps electron-builder discovery.
 */
export function listDesktopPublishScripts(
  env: PublishScriptEnvironment,
  cwd: string,
): PublishScript[] | null {
  const saved = ownerConfig(env, cwd).scripts.filter((script) => script.desktop);
  if (saved.length > 0) return saved.map((script) => wireScript(env, cwd, script));
  return projectDesktopIds(env, cwd) ? [] : null;
}

function fitsWire(entry: RawEntry): boolean {
  return (
    entry.id.length <= 120 &&
    entry.label.length <= 200 &&
    entry.command.length <= 500 &&
    entry.args.length <= 100 &&
    entry.args.every((arg) => arg.length <= 2000) &&
    formatPublishCommand(entry.command, entry.args).length <= 2000 &&
    ![entry.id, entry.label, entry.command, ...entry.args].some(hasUnsafeReviewCharacter)
  );
}

/** What the project's files propose, compared with what the Owner already saved. */
export function listPublishScriptSuggestions(
  env: PublishScriptEnvironment,
  cwd: string,
): PublishScriptSuggestion[] {
  let desktopIds: string[] = [];
  try {
    desktopIds = projectDesktopIds(env, cwd) ?? [];
  } catch {
    // The Desktop page reports an invalid selection; Custom still lists the commands.
  }
  const saved = ownerConfig(env, cwd).scripts;
  const seen = new Set<string>();
  const suggestions: PublishScriptSuggestion[] = [];
  for (const entry of projectEntries(env, cwd)) {
    if (seen.has(entry.id) || !fitsWire(entry)) continue;
    seen.add(entry.id);
    const existing = saved.find((script) => script.id === entry.id);
    let status: PublishScriptSuggestion["status"] = "new";
    if (existing) {
      const same =
        existing.program === entry.command &&
        JSON.stringify(existing.args) === JSON.stringify(entry.args) &&
        !needsReview(env, cwd, existing);
      status = same ? "added" : "changed";
    }
    suggestions.push({
      id: entry.id,
      label: entry.label,
      program: entry.command,
      args: entry.args,
      command: formatPublishCommand(entry.command, entry.args),
      desktop: desktopIds.includes(entry.id),
      status,
    });
    if (suggestions.length >= MAX_OWNER_SCRIPTS) break;
  }
  return suggestions;
}

export interface OwnerScriptInput {
  scriptId?: string;
  label: string;
  program: string;
  args: string[];
  desktop: boolean;
}

function invalidScript(message: string): never {
  throw new StoreSubmissionError(STORE_SUBMISSION_CODES.scriptInvalid, message);
}

/**
 * A review surface must not be able to hide a command behind control or bidirectional text.
 * The command is shown to the Owner before it is saved, so a value that can reorder the
 * rendered line is refused rather than escaped in one client only.
 */
function hasUnsafeReviewCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x08 || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f))
      return true;
    if (code >= 0x7f && code <= 0x9f) return true;
    if (code >= 0x200b && code <= 0x200f) return true;
    if (code >= 0x2028 && code <= 0x202e) return true;
    if (code >= 0x2066 && code <= 0x2069) return true;
    if (code === 0xfeff) return true;
  }
  return false;
}

function assertReviewableText(parts: readonly string[]): void {
  if (parts.some(hasUnsafeReviewCharacter))
    invalidScript("A command cannot contain control or bidirectional text.");
}

function assertCommand(program: string, args: readonly string[]): void {
  if (!program.trim()) invalidScript("Enter the command to run.");
  if ([program, ...args].some((part) => ["\u0000", "\r", "\n"].some((c) => part.includes(c))))
    invalidScript("A command must stay on one line.");
  assertReviewableText([program, ...args]);
  if (formatPublishCommand(program, args).length > 2000) invalidScript("The command is too long.");
}

function newScriptId(label: string, taken: readonly OwnerScript[]): string {
  const slug =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "script";
  let id = slug;
  for (let next = 2; taken.some((script) => script.id === id); next += 1) id = `${slug}-${next}`;
  return id;
}

/** Create or replace one saved script. The caller has already established Owner authority. */
export function withOwnerScript(
  env: PublishScriptEnvironment,
  cwd: string,
  config: OwnerPublishConfig,
  input: OwnerScriptInput,
): { config: OwnerPublishConfig; scriptId: string } {
  const program = input.program.trim();
  const label = input.label.trim();
  if (!label) invalidScript("Give the script a name.");
  assertReviewableText([label]);
  assertCommand(program, input.args);
  const id = input.scriptId?.trim() || newScriptId(label, config.scripts);
  const script: OwnerScript = {
    id,
    label,
    program,
    args: input.args,
    desktop: input.desktop,
    pin: readCommandPin(env, cwd, program),
  };
  const index = config.scripts.findIndex((entry) => entry.id === id);
  const scripts =
    index < 0
      ? [...config.scripts, script]
      : config.scripts.map((entry, at) => (at === index ? script : entry));
  if (scripts.length > MAX_OWNER_SCRIPTS)
    invalidScript(`A project can keep up to ${MAX_OWNER_SCRIPTS} publish scripts.`);
  if (scripts.filter((entry) => entry.desktop).length > MAX_OWNER_DESKTOP_SCRIPTS)
    invalidScript(`A project can keep up to ${MAX_OWNER_DESKTOP_SCRIPTS} desktop commands.`);
  return { config: { ...config, scripts }, scriptId: id };
}

export function withoutOwnerScript(
  config: OwnerPublishConfig,
  scriptId: string,
): OwnerPublishConfig {
  return { ...config, scripts: config.scripts.filter((script) => script.id !== scriptId) };
}

export interface OwnerVersionBumpInput {
  mode: "command" | "default" | "unset";
  program?: string;
  args?: string[];
  credentials?: boolean;
}

export function withOwnerVersionBump(
  env: PublishScriptEnvironment,
  cwd: string,
  config: OwnerPublishConfig,
  input: OwnerVersionBumpInput,
): OwnerPublishConfig {
  if (input.mode === "unset") return { ...config, versionBump: null };
  if (input.mode === "default") return { ...config, versionBump: { mode: "default" } };
  const program = input.program?.trim() ?? "";
  const args = input.args ?? [];
  assertCommand(program, args);
  return {
    ...config,
    versionBump: {
      mode: "command",
      program,
      args,
      credentials: input.credentials === true,
      pin: readCommandPin(env, cwd, program),
    },
  };
}

export interface PublishVersionBump {
  command: string;
  args: string[];
  /** The project opts into the Play credential so the bump can read the track. */
  credentials: boolean;
}

/**
 * The `versionBump` a project file proposes. It never runs from here: a store version code
 * that lives outside app.json needs the Owner to add the command first.
 */
export function readSuggestedVersionBump(
  env: PublishScriptEnvironment,
  cwd: string,
): PublishVersionBump | null {
  const declaration = env.readTextFile(env.join(cwd, DECLARATION_FILE));
  if (declaration === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(declaration);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const declared = (parsed as { versionBump?: unknown }).versionBump;
  if (typeof declared !== "object" || declared === null) return null;
  const candidate = declared as Record<string, unknown>;
  const command = typeof candidate.command === "string" ? candidate.command.trim() : "";
  if (command.length === 0) return null;
  const args = Array.isArray(candidate.args)
    ? candidate.args.filter((value): value is string => typeof value === "string")
    : [];
  if ([command, ...args].some(hasUnsafeReviewCharacter)) return null;
  return { command, args, credentials: candidate.credentials === true };
}

/** The version-bump command the Owner saved, if it can run as reviewed. */
export function readPublishVersionBump(
  env: PublishScriptEnvironment,
  cwd: string,
): PublishVersionBump | null {
  const saved = ownerConfig(env, cwd).versionBump;
  if (saved?.mode !== "command" || needsReview(env, cwd, saved)) return null;
  return { command: saved.program, args: saved.args, credentials: saved.credentials };
}

/**
 * Why a release must wait for the Owner, or null. Skipping a suggested or changed command
 * silently would upload a build with the wrong version code.
 */
export function versionBumpBlocker(
  env: PublishScriptEnvironment,
  cwd: string,
): { reason: string; nextStep: string } | null {
  const saved: OwnerVersionBump | null = ownerConfig(env, cwd).versionBump;
  const update = "Update Amble on this device if Custom has no version command setting.";
  if (saved?.mode === "command" && needsReview(env, cwd, saved))
    return {
      reason: "package.json scripts changed after you saved the version command.",
      nextStep: `Review and save the version command again in Publish → Custom. ${update}`,
    };
  // Amble's built-in version step (expo.android.versionCode in app.json) runs instead of a
  // suggested command nobody has added; only a project with no built-in step waits.
  const hasBuiltInStep = env.readTextFile(env.join(cwd, "app.json")) !== null;
  if (!saved && !hasBuiltInStep && readSuggestedVersionBump(env, cwd))
    return {
      reason:
        "This project suggests a version command. Amble runs only a command an Owner has added.",
      nextStep: `Add it, or choose the default version step, in Publish → Custom. ${update}`,
    };
  return null;
}

/** Whether the project asks Publish to regenerate the native project before building. */
export function readPublishPrebuild(env: PublishScriptEnvironment, cwd: string): boolean {
  const declaration = env.readTextFile(env.join(cwd, DECLARATION_FILE));
  if (declaration === null) return false;
  try {
    const parsed = JSON.parse(declaration) as { prebuild?: unknown };
    return parsed !== null && typeof parsed === "object" && parsed.prebuild === true;
  } catch {
    return false;
  }
}

function findSavedScript(
  env: PublishScriptEnvironment,
  cwd: string,
  scriptId: string,
): OwnerScript {
  const script = ownerConfig(env, cwd).scripts.find((candidate) => candidate.id === scriptId);
  if (!script) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.scriptNotAdded,
      "This publish script has not been added on this computer. An Owner can add it in Publish → Custom; update Amble on this device if it has no Add button.",
    );
  }
  if (needsReview(env, cwd, script)) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.scriptChanged,
      "package.json scripts changed after this publish script was saved. An Owner needs to review and save it again in Publish → Custom.",
    );
  }
  return script;
}

/** Run one saved script by id. The run request never supplies a command or arguments. */
export async function runPublishScript(
  env: PublishScriptEnvironment,
  input: { cwd: string; scriptId: string },
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const script = findSavedScript(env, input.cwd, input.scriptId);
  return env.run(script.program, script.args, input.cwd);
}
