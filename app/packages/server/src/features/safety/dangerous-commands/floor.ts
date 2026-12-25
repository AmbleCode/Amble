/**
 * The dangerous-command floor (ADR-0230): policy, request annotation and response clamping.
 *
 * The floor never blocks. It makes sure a command with no recovery path is shown to a person with
 * a plain explanation, that no mode or earlier grant answers for them, and that the answer is a
 * one-time allow. The owner can switch it off or exempt single rules in `dangerous-commands.json`
 * in the Amble home directory; an overridden finding is still shown in the prompt as a warning.
 */
// The policy is re-read per request by synchronous seams (applyDangerousCommandFloor and
// isFlooredBash run in the agent manager's sync event path), so this read stays sync to keep "an
// edit applies to the next request". The file is tiny and local.
// oxlint-disable-next-line paseo/no-sync-io
import { readFileSync } from "node:fs";
import path from "node:path";

import type {
  AgentPermissionAction,
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "../../../server/agent/agent-sdk-types.js";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { classifyCommand, type CommandClassification, type CommandFinding } from "./classify.js";

export type FloorMode = "floor" | "off";
/** What the owner's file looks like to the daemon. */
export type FloorPolicyFileState = "missing" | "ok" | "unreadable";

export interface FloorPolicy {
  /** `floor`: hardline findings force a prompt. `off`: they are warnings like any other. */
  mode: FloorMode;
  /** Rule ids the owner exempted; findings for them are dropped. */
  allowRules: readonly string[];
}

/**
 * What the selected computer will do on its next permission request. Every field is read from the
 * file or the environment; none of it is cached, so an owner edit applies to the next prompt.
 */
export interface FloorPolicySnapshot {
  effectiveMode: FloorMode;
  /** The file's `mode`, or null when there is no file to read or it cannot be read. */
  savedMode: FloorMode | null;
  allowRules: string[];
  fileState: FloorPolicyFileState;
  /** Set when `AMBLE_DANGEROUS_COMMAND_FLOOR` decides the mode. A file edit then changes nothing. */
  environmentOverride: FloorMode | null;
}

export const DEFAULT_FLOOR_POLICY: FloorPolicy = { mode: "floor", allowRules: [] };
export const FLOOR_POLICY_FILE = "dangerous-commands.json";
export const FLOOR_ENVIRONMENT_VARIABLE = "AMBLE_DANGEROUS_COMMAND_FLOOR";

interface FloorPolicyRead {
  fileState: FloorPolicyFileState;
  /** The parsed JSON object, kept so a save can preserve keys the daemon does not know. */
  document: Record<string, unknown> | null;
  /** The file's own mode. Null when missing or unreadable, because there is nothing to report. */
  mode: FloorMode | null;
  allowRules: string[];
}

function environmentMode(env: Readonly<NodeJS.ProcessEnv>): FloorMode | null {
  return env[FLOOR_ENVIRONMENT_VARIABLE] === "off" ? "off" : null;
}

/**
 * Reads the owner's file. Anything that is not a JSON object is `unreadable`: the daemon keeps the
 * floor and refuses to write, rather than replacing content it did not understand.
 */
function readFloorPolicyFile(home: string): FloorPolicyRead {
  let raw: string;
  try {
    raw = readFileSync(path.join(home, FLOOR_POLICY_FILE), "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    return {
      fileState: code === "ENOENT" ? "missing" : "unreadable",
      document: null,
      mode: null,
      allowRules: [],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { fileState: "unreadable", document: null, mode: null, allowRules: [] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { fileState: "unreadable", document: null, mode: null, allowRules: [] };
  }
  const record = parsed as { mode?: unknown; allowRules?: unknown };
  return {
    fileState: "ok",
    document: parsed as Record<string, unknown>,
    mode: record.mode === "off" ? "off" : "floor",
    allowRules: Array.isArray(record.allowRules)
      ? record.allowRules.filter((rule): rule is string => typeof rule === "string")
      : [],
  };
}

/** Reads the owner's policy. A missing file is the default; an unreadable one keeps the floor on. */
export function loadFloorPolicy(
  home: string,
  env: Readonly<NodeJS.ProcessEnv> = process.env,
): FloorPolicy {
  const read = readFloorPolicyFile(home);
  return {
    mode: environmentMode(env) ?? read.mode ?? DEFAULT_FLOOR_POLICY.mode,
    allowRules: read.allowRules,
  };
}

/** The honest state the Settings switch shows: what runs now, and why. */
export function inspectFloorPolicy(
  home: string,
  env: Readonly<NodeJS.ProcessEnv> = process.env,
): FloorPolicySnapshot {
  const read = readFloorPolicyFile(home);
  const override = environmentMode(env);
  return {
    effectiveMode: override ?? read.mode ?? DEFAULT_FLOOR_POLICY.mode,
    savedMode: read.fileState === "ok" ? read.mode : null,
    allowRules: read.allowRules,
    fileState: read.fileState,
    environmentOverride: override,
  };
}

export type SaveFloorModeResult =
  | { ok: true; snapshot: FloorPolicySnapshot }
  | { ok: false; reason: "unreadable" | "environment" | "write_failed" };

/**
 * Saves the mode for the selected computer, preserving `allowRules` and any keys this daemon does
 * not know. A file it could not read is never overwritten, and an environment override is not
 * silently defeated: both refuse and report why.
 */
export async function saveFloorMode(
  home: string,
  mode: FloorMode,
  env: Readonly<NodeJS.ProcessEnv> = process.env,
): Promise<SaveFloorModeResult> {
  if (environmentMode(env)) return { ok: false, reason: "environment" };
  const read = readFloorPolicyFile(home);
  if (read.fileState === "unreadable") return { ok: false, reason: "unreadable" };
  const document = read.document ? { ...read.document, mode } : { mode };
  try {
    await writeJsonFileAtomic(path.join(home, FLOOR_POLICY_FILE), document);
  } catch {
    return { ok: false, reason: "write_failed" };
  }
  return { ok: true, snapshot: inspectFloorPolicy(home, env) };
}

export interface FloorVerdict {
  /** `hardline` only while the floor is on; otherwise a would-be hardline reads as `dangerous`. */
  tier: "hardline" | "dangerous";
  findings: CommandFinding[];
}

function softened(finding: CommandFinding, policy: FloorPolicy): CommandFinding {
  if (policy.mode !== "off" || finding.tier !== "hardline") return finding;
  return Object.assign({}, finding, { tier: "dangerous" as const });
}

export function applyPolicy(
  classification: CommandClassification,
  policy: FloorPolicy,
): FloorVerdict | null {
  const findings = classification.findings
    .filter((finding) => !policy.allowRules.includes(finding.ruleId))
    .map((finding) => softened(finding, policy));
  if (findings.length === 0) return null;
  const tier = findings.some((finding) => finding.tier === "hardline") ? "hardline" : "dangerous";
  return { tier, findings };
}

export function assessCommand(command: string, policy: FloorPolicy): FloorVerdict | null {
  return applyPolicy(classifyCommand(command), policy);
}

const SHELL_TOOL_NAMES =
  /^(?:bash|shell|exec_command|local_shell|run_shell_command|terminal|command)$/i;

/** The shell command a permission request asks to run, or null when it is not a shell request. */
export function shellCommandOf(request: AgentPermissionRequest): string | null {
  if (request.kind !== "tool") return null;
  if (request.detail?.type === "shell" && request.detail.command) return request.detail.command;
  if (!SHELL_TOOL_NAMES.test(request.name)) return null;
  const input = request.input;
  const patterns = openCodePatternsOf(request);
  if (patterns) return patterns;
  const raw = input?.command ?? input?.cmd;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw) && raw.every((part) => typeof part === "string")) {
    return (raw as string[]).join(" ");
  }
  return null;
}

/** OpenCode names a shell command only in `patterns`, one entry per chained command. */
function openCodePatternsOf(request: AgentPermissionRequest): string | null {
  const patterns = request.provider === "opencode" ? request.input?.patterns : undefined;
  if (!Array.isArray(patterns) || patterns.length === 0) return null;
  return patterns.every((part) => typeof part === "string") ? patterns.join("\n") : null;
}

const PERSISTENT_ACTION = /always|session|remember|persist|forever|project|user/i;

export interface DangerousCommandMetadata {
  tier: "hardline" | "dangerous";
  /** True when the floor forced this prompt: no mode, rule or earlier grant could answer it. */
  floor: boolean;
  rules: { id: string; reason: string }[];
}

export function describeVerdict(verdict: FloorVerdict): string {
  const reasons = verdict.findings.map((finding) => finding.reason).join("; ");
  return verdict.tier === "hardline"
    ? `Amble stopped to ask: ${reasons}. This has no way back, so it needs your approval every time. Approving applies to this one command only.`
    : `Careful: ${reasons}.`;
}

export function isOneTimeAction(action: AgentPermissionAction): boolean {
  return action.behavior === "deny" || !PERSISTENT_ACTION.test(action.id);
}

/**
 * Returns the request with the verdict attached. For a hardline verdict it also removes the ways
 * to remember the answer (permission suggestions and "always"-style actions). Pure.
 */
export function annotateRequest(
  request: AgentPermissionRequest,
  verdict: FloorVerdict,
): AgentPermissionRequest {
  const floor = verdict.tier === "hardline";
  const metadata: DangerousCommandMetadata = {
    tier: verdict.tier,
    floor,
    rules: verdict.findings.map(({ ruleId, reason }) => ({ id: ruleId, reason })),
  };
  const note = describeVerdict(verdict);
  const next: AgentPermissionRequest = {
    ...request,
    description: request.description ? `${note}\n\n${request.description}` : note,
    metadata: { ...request.metadata, dangerousCommand: metadata },
  };
  if (floor) {
    delete next.suggestions;
    if (request.actions) next.actions = request.actions.filter(isOneTimeAction);
  }
  return next;
}

export function dangerousCommandOf(
  request: AgentPermissionRequest,
): DangerousCommandMetadata | null {
  const value = request.metadata?.dangerousCommand as DangerousCommandMetadata | undefined;
  return value && typeof value === "object" && Array.isArray(value.rules) ? value : null;
}

/**
 * Narrows an answer to a floored request to a one-time allow: lasting permission updates are
 * dropped and a persistent action id falls back to the request's one-time allow action.
 */
export function clampResponse(
  request: AgentPermissionRequest,
  response: AgentPermissionResponse,
): AgentPermissionResponse {
  const meta = dangerousCommandOf(request);
  if (!meta?.floor || response.behavior !== "allow") return response;
  const { updatedPermissions: _dropped, ...rest } = response;
  void _dropped;
  if (rest.selectedActionId && PERSISTENT_ACTION.test(rest.selectedActionId)) {
    const once = request.actions?.find(
      (action) => action.behavior === "allow" && isOneTimeAction(action),
    );
    if (once) rest.selectedActionId = once.id;
    else delete rest.selectedActionId;
  }
  return rest;
}

/** Whether a mode or rule may answer a request for this command on its own. */
export function mayAutoApprove(command: string, policy: FloorPolicy): boolean {
  return assessCommand(command, policy)?.tier !== "hardline";
}
