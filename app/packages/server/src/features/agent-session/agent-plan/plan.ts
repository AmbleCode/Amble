import { createHash, randomUUID } from "node:crypto";
import {
  DEVELOPER_SOURCE_MAX_BYTES,
  isDeveloperSourcePath,
} from "../../../server/file-explorer/developer-source-policy.js";

const MAX_PLAN_SUMMARY = 500;
const MAX_PLAN_ITEMS = 64;
const MAX_PLAN_TEXT = 2_000;
const MAX_COMMAND_ARGS = 32;
const MAX_COMMAND_ARG = 256;
const REVISION = /^[a-f0-9]{64}$/;
const IDENTIFIER = /^[a-z0-9][a-z0-9._-]{0,79}$/;

export type AgentPlanCode =
  | "AGENT_PLAN_INVALID"
  | "AGENT_APPROVAL_REQUIRED"
  | "AGENT_SCOPE_CHANGED"
  | "AGENT_APPLY_FAILED";

export const AGENT_PLAN_CODES = {
  invalid: "AGENT_PLAN_INVALID",
  approvalRequired: "AGENT_APPROVAL_REQUIRED",
  scopeChanged: "AGENT_SCOPE_CHANGED",
  applyFailed: "AGENT_APPLY_FAILED",
} as const satisfies Record<string, AgentPlanCode>;

export class AgentPlanError extends Error {
  constructor(
    public readonly code: AgentPlanCode,
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = "AgentPlanError";
  }
}

export interface AgentPlanChange {
  readonly id: string;
  readonly path: string;
  readonly beforeRevision: string;
  readonly beforeContent: string;
  readonly afterContent: string;
}

export interface AgentPlanCommand {
  readonly id: string;
  readonly executable: string;
  readonly args: readonly string[];
  readonly purpose: string;
}

export interface AgentPlan {
  readonly id: string;
  readonly digest: string;
  readonly projectId: string;
  readonly providerId: string;
  readonly summary: string;
  readonly changes: readonly AgentPlanChange[];
  readonly commands: readonly AgentPlanCommand[];
  readonly risks: readonly string[];
  readonly verification: readonly string[];
  readonly createdAt: string;
}

interface PlanOptions {
  readonly projectId: string;
  readonly now?: Date;
  readonly createId?: () => string;
}

function invalid(message = "The agent plan could not be reviewed safely."): AgentPlanError {
  return new AgentPlanError(AGENT_PLAN_CODES.invalid, message);
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });
}

function hasUnsafeTextControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127;
  });
}

function boundedText(value: unknown, limit: number, message: string): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > limit ||
    hasControlCharacter(value)
  )
    throw invalid(message);
  return value;
}

function boundedContent(value: unknown, limit: number, message: string): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > limit ||
    hasUnsafeTextControlCharacter(value)
  )
    throw invalid(message);
  return value;
}

function safeList(value: unknown, limit: number, message: string): string[] {
  if (!Array.isArray(value) || value.length > MAX_PLAN_ITEMS) throw invalid(message);
  return value.map((entry) => boundedText(entry, limit, message));
}

function digestPlan(input: Omit<AgentPlan, "digest">): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        projectId: input.projectId,
        providerId: input.providerId,
        summary: input.summary,
        changes: input.changes,
        commands: input.commands,
        risks: input.risks,
        verification: input.verification,
      }),
      "utf8",
    )
    .digest("hex");
}

function validateChange(value: unknown): AgentPlanChange {
  const source = record(value);
  if (!source) throw invalid();
  const allowed = new Set(["id", "path", "beforeRevision", "beforeContent", "afterContent"]);
  if (Object.keys(source).some((key) => !allowed.has(key))) throw invalid();
  const id = boundedText(source.id, 80, "The proposed file change identifier is invalid.");
  if (!IDENTIFIER.test(id)) throw invalid("The proposed file change identifier is invalid.");
  const path = boundedText(source.path, 240, "The proposed file path is invalid.");
  if (!isDeveloperSourcePath(path))
    throw invalid("The proposed file path is outside the editable developer source scope.");
  const beforeRevision = boundedText(
    source.beforeRevision,
    64,
    "The proposed file revision is invalid.",
  );
  if (!REVISION.test(beforeRevision)) throw invalid("The proposed file revision is invalid.");
  const beforeContent = boundedContent(
    source.beforeContent,
    DEVELOPER_SOURCE_MAX_BYTES,
    "The proposed original file content is invalid.",
  );
  const afterContent = boundedContent(
    source.afterContent,
    DEVELOPER_SOURCE_MAX_BYTES,
    "The proposed replacement file content is invalid.",
  );
  return Object.freeze({ id, path, beforeRevision, beforeContent, afterContent });
}

function validateCommand(value: unknown): AgentPlanCommand {
  const source = record(value);
  if (!source) throw invalid();
  const allowed = new Set(["id", "executable", "args", "purpose"]);
  if (Object.keys(source).some((key) => !allowed.has(key))) throw invalid();
  const id = boundedText(source.id, 80, "The proposed command identifier is invalid.");
  if (!IDENTIFIER.test(id)) throw invalid("The proposed command identifier is invalid.");
  const executable = boundedText(
    source.executable,
    MAX_COMMAND_ARG,
    "The proposed command executable is invalid.",
  );
  if (executable.includes("/") || executable.includes("\\") || /[;&|<>`$]/.test(executable))
    throw invalid("The proposed command executable is invalid.");
  if (!Array.isArray(source.args) || source.args.length > MAX_COMMAND_ARGS)
    throw invalid("The proposed command arguments are invalid.");
  const args = source.args.map((arg) =>
    boundedText(arg, MAX_COMMAND_ARG, "The proposed command arguments are invalid."),
  );
  const purpose = boundedText(
    source.purpose,
    MAX_PLAN_TEXT,
    "The proposed command purpose is invalid.",
  );
  return Object.freeze({ id, executable, args: Object.freeze(args), purpose });
}

export function createAgentPlan(value: unknown, options: PlanOptions): AgentPlan {
  const source = record(value);
  if (!source || source.projectId !== options.projectId)
    throw invalid("The proposed plan belongs to a different project.");
  const allowed = new Set([
    "projectId",
    "providerId",
    "summary",
    "changes",
    "commands",
    "risks",
    "verification",
  ]);
  if (Object.keys(source).some((key) => !allowed.has(key))) throw invalid();
  const providerId = boundedText(source.providerId, 80, "The plan provider is invalid.");
  if (!IDENTIFIER.test(providerId)) throw invalid("The plan provider is invalid.");
  const summary = boundedText(source.summary, MAX_PLAN_SUMMARY, "The plan summary is invalid.");
  if (!Array.isArray(source.changes) || source.changes.length > MAX_PLAN_ITEMS)
    throw invalid("The plan contains too many file changes.");
  const changes = source.changes.map(validateChange);
  if (new Set(changes.map((change) => change.id)).size !== changes.length)
    throw invalid("The plan contains duplicate file changes.");
  if (!Array.isArray(source.commands) || source.commands.length > MAX_PLAN_ITEMS)
    throw invalid("The plan contains too many commands.");
  const commands = source.commands.map(validateCommand);
  if (new Set(commands.map((command) => command.id)).size !== commands.length)
    throw invalid("The plan contains duplicate commands.");
  const risks = safeList(source.risks, MAX_PLAN_TEXT, "The plan risks are invalid.");
  const verification = safeList(
    source.verification,
    MAX_PLAN_TEXT,
    "The plan verification steps are invalid.",
  );
  const now = options.now ?? new Date();
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw invalid();
  const input = {
    projectId: options.projectId,
    providerId,
    summary,
    changes: Object.freeze(changes),
    commands: Object.freeze(commands),
    risks: Object.freeze(risks),
    verification: Object.freeze(verification),
    createdAt: now.toISOString(),
    id: `plan-${(options.createId ?? randomUUID)()}`,
  } satisfies Omit<AgentPlan, "digest">;
  return Object.freeze({ ...input, digest: digestPlan(input) });
}

export function diffText(change: AgentPlanChange): string {
  const before = change.beforeContent.split("\n");
  const after = change.afterContent.split("\n");
  const lines: string[] = [`--- ${change.path}`, `+++ ${change.path}`];
  const length = Math.max(before.length, after.length);
  for (let index = 0; index < length; index += 1) {
    const left = before[index];
    const right = after[index];
    if (left === right && left !== undefined) lines.push(` ${left}`);
    else {
      if (left !== undefined) lines.push(`-${left}`);
      if (right !== undefined) lines.push(`+${right}`);
    }
  }
  return lines.join("\n");
}
