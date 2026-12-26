// Based on hermes-agent agent/subagents/effect_fence.py (feat(subagents): fence uncertain child
// writes before an automatic resume), MIT, Copyright (c) 2025 Nous Research.
// Changes for Amble:
//  - the cut-off request is read from the agent's timeline (effect-occurrences.ts);
//  - the readback adapters read the file a cut-off write or edit named;
//  - Hermes returns a "blocked" tool result. Amble hands an identical repeat to its permission
//    prompt instead (Claude's PreToolUse `ask`), so the person decides, as Hermes' `approve()` does;
//  - the record keeps a digest of each call and never its arguments.
//
// A child killed after a remote write but before its result was saved used to be resumed with only
// an instruction not to repeat the call. Now the automatic continue reconciles the timeline first:
// each mutating call with no ending is checked against a readback, and every call not proven
// absent is fenced. An identical repeat from the resumed agent is put to the person instead of
// running unasked; reads and different calls still run, so the agent can look the effect up.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { isCheck, splitShellSegments } from "../shell-command-analysis.js";
import { oneLine } from "./cut-off.js";
import { pendingCalls } from "./effect-occurrences.js";
import type { AgentTimelineItem } from "../agent-sdk-types.js";

export interface FenceOperation {
  tool: string;
  /** What identifies the call. Hashed, never stored. */
  key: string;
}

export interface FenceRecord {
  /** sha256 of the tool and its identifying key. The arguments themselves are never kept. */
  digest: string;
  tool: string;
  /** The call id of the cut-off call, `#n`-suffixed when the provider reused it. */
  occurrence: string;
  /** The program or file name only, for the person and the agent. */
  summary: string;
  recordedAt: string;
}

/**
 * A fence guards the resumed work, not the agent for good: after this long the call is the agent's
 * own again. A new reconcile, or the person approving, ends it sooner.
 */
const FENCE_LIFETIME_MS = 6 * 60 * 60 * 1000;

const READ_ONLY_COMMANDS = new Set([
  "ls",
  "dir",
  "cat",
  "pwd",
  "head",
  "tail",
  "wc",
  "rg",
  "grep",
  "stat",
  "which",
  "whoami",
  "date",
  "type",
]);
const READ_ONLY_GIT = new Set([
  "status",
  "diff",
  "log",
  "show",
  "branch",
  "rev-parse",
  "ls-files",
  "remote",
  "describe",
  "blame",
]);
const READ_LIKE_TOOL = /^(?:read|grep|glob|ls|search|websearch|webfetch|fetch|todo\w*|task\w*)$/i;
const WRITES_OUTPUT = /[>]|\btee\b/;

function sha(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, child]) => child !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(",")}}`;
}

/** A shell command that only reads, or only runs a check, changes nothing worth fencing. */
export function isReadOnlyShell(command: string): boolean {
  const segments = splitShellSegments(command.trim());
  if (segments.length === 0 || WRITES_OUTPUT.test(command.replace(/2>&1/g, ""))) return false;
  return segments.every((segment) => {
    if (isCheck(segment.tokens)) return true;
    const [head, second] = segment.tokens;
    if (!head) return false;
    if (READ_ONLY_COMMANDS.has(head)) return true;
    if (head === "cd") return true;
    return head === "git" && second !== undefined && READ_ONLY_GIT.has(second);
  });
}

function shellOperation(command: string): FenceOperation | null {
  const flat = command.split(/\s+/).filter(Boolean).join(" ");
  return !flat || isReadOnlyShell(flat) ? null : { tool: "shell", key: flat };
}

/** The call a timeline row recorded, or null when it only reads. */
export function operationOfDetail(name: string, detail: ToolCallDetail): FenceOperation | null {
  switch (detail.type) {
    case "shell":
      return shellOperation(detail.command);
    case "write":
      return { tool: "write", key: `${detail.filePath}\0${sha(detail.content ?? "")}` };
    case "edit":
      return {
        tool: "edit",
        key: `${detail.filePath}\0${sha(detail.oldString ?? "")}\0${sha(detail.newString ?? "")}`,
      };
    case "unknown":
      return READ_LIKE_TOOL.test(name)
        ? null
        : { tool: name.toLowerCase(), key: canonical(detail.input) };
    default:
      // Reads, searches, fetches, plans, sub-agents and setup logs are not fenced.
      return null;
  }
}

/** The same call as the provider's tool hook sees it before it runs. */
export function operationOfHook(toolName: string, input: unknown): FenceOperation | null {
  const args = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  if (toolName === "Bash") return shellOperation(text(args.command));
  if (toolName === "Write") {
    return { tool: "write", key: `${text(args.file_path)}\0${sha(text(args.content))}` };
  }
  if (toolName === "Edit") {
    return {
      tool: "edit",
      key: `${text(args.file_path)}\0${sha(text(args.old_string))}\0${sha(text(args.new_string))}`,
    };
  }
  return READ_LIKE_TOOL.test(toolName)
    ? null
    : { tool: toolName.toLowerCase(), key: canonical(args) };
}

export function operationDigest(operation: FenceOperation): string {
  return sha(`${operation.tool}\0${operation.key}`);
}

/**
 * What the record says about a call. Only the program or the file's name, never the arguments:
 * a command line can carry a token, and the agent knows what it ran.
 */
function summaryOf(name: string, detail: ToolCallDetail): string {
  if (detail.type === "shell") {
    const [head] = splitShellSegments(detail.command.trim())[0]?.tokens ?? [];
    return head
      ? `a shell command starting with \`${oneLine(path.basename(head))}\``
      : "a shell command";
  }
  if (detail.type === "write" || detail.type === "edit")
    return `${detail.type} of \`${oneLine(path.basename(detail.filePath))}\``;
  return `the \`${oneLine(name)}\` tool`;
}

export type ReadbackResult = "absent" | "present" | "unknown";

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? null : "unreadable";
  }
}

/**
 * The declared readback for a call whose effect can be looked up. Only a readback that proves the
 * effect absent lifts a fence: a write whose file is missing, an edit whose old text is still there.
 */
export async function readbackOf(detail: ToolCallDetail, cwd: string): Promise<ReadbackResult> {
  if (detail.type === "write") {
    const text = await readText(path.resolve(cwd, detail.filePath));
    if (text === null) return "absent";
    if (text === "unreadable") return "unknown";
    return text === (detail.content ?? "") ? "present" : "unknown";
  }
  if (detail.type === "edit" && detail.oldString && detail.newString !== undefined) {
    const text = await readText(path.resolve(cwd, detail.filePath));
    if (text === null || text === "unreadable") return "unknown";
    const hasOld = text.includes(detail.oldString);
    const hasNew = detail.newString !== "" && text.includes(detail.newString);
    if (hasNew && !hasOld) return "present";
    return hasOld && !hasNew ? "absent" : "unknown";
  }
  return "unknown";
}

/**
 * Every mutating call of the cut-off request that is not proven absent. A call with no ending may
 * have run, so it is fenced unless a readback shows it did not.
 */
export async function reconcileUncertain(
  timeline: readonly AgentTimelineItem[],
  cwd: string,
  now: () => Date = () => new Date(),
): Promise<FenceRecord[]> {
  const records: FenceRecord[] = [];
  for (const { item, occurrence } of pendingCalls(timeline)) {
    const operation = operationOfDetail(item.name, item.detail);
    if (!operation) continue;
    if ((await readbackOf(item.detail, cwd)) === "absent") continue;
    const digest = operationDigest(operation);
    if (records.some((record) => record.digest === digest)) continue;
    records.push({
      digest,
      tool: operation.tool,
      occurrence,
      summary: summaryOf(item.name, item.detail),
      recordedAt: now().toISOString(),
    });
  }
  return records;
}

/** Durable and owner-scoped: one file per agent under the daemon's home. */
export class EffectFenceStore {
  private readonly cache = new Map<string, FenceRecord[]>();

  constructor(private readonly directory: string) {}

  private fileOf(agentId: string): string {
    return path.join(this.directory, `${agentId.replace(/[^A-Za-z0-9_-]/g, "_")}.json`);
  }

  async list(agentId: string): Promise<readonly FenceRecord[]> {
    const cached = this.cache.get(agentId);
    if (cached) return cached;
    let records: FenceRecord[] = [];
    try {
      const parsed = JSON.parse(await readFile(this.fileOf(agentId), "utf8")) as unknown;
      if (Array.isArray(parsed)) {
        records = parsed.filter(
          (entry): entry is FenceRecord =>
            !!entry &&
            typeof entry === "object" &&
            typeof (entry as FenceRecord).digest === "string",
        );
      }
    } catch {
      // No record, or one that cannot be read: nothing is fenced.
    }
    this.cache.set(agentId, records);
    return records;
  }

  /** The fence after this reconcile. An empty list removes the record. */
  async replace(agentId: string, records: readonly FenceRecord[]): Promise<void> {
    this.cache.set(agentId, [...records]);
    const file = this.fileOf(agentId);
    if (records.length === 0) {
      await rm(file, { force: true });
      return;
    }
    await mkdir(this.directory, { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(records), "utf8");
    await rename(temporary, file);
  }

  /** The record of a fenced call, when this exact call is fenced. */
  async fenced(
    agentId: string,
    operation: FenceOperation,
    now: () => number = Date.now,
  ): Promise<FenceRecord | null> {
    const digest = operationDigest(operation);
    return (
      (await this.list(agentId)).find(
        (record) =>
          record.digest === digest && now() - Date.parse(record.recordedAt) < FENCE_LIFETIME_MS,
      ) ?? null
    );
  }

  /** The person approved this call: lift its fence for good. */
  async approve(agentId: string, digest: string): Promise<void> {
    await this.replace(
      agentId,
      (await this.list(agentId)).filter((record) => record.digest !== digest),
    );
  }
}

/** Adds what was fenced to the built-in resume prompt. A prompt the person wrote is left as written. */
export function withFenceNote(
  prompt: string,
  builtIn: string,
  records: readonly FenceRecord[],
): string {
  if (records.length === 0 || prompt !== builtIn) return prompt;
  const lines = records.map((record) => `- ${record.summary}`).join("\n");
  const note =
    "These calls were running when the restart cut you off, and they may already have taken " +
    "effect. Look their effect up before you repeat one; Amble asks the person before an " +
    `identical repeat runs:\n${lines}\n`;
  return prompt.replace("</paseo-system>", `${note}</paseo-system>`);
}

interface PreToolUseInput {
  hook_event_name?: string;
  tool_name?: string;
  tool_input?: unknown;
}

/**
 * A PreToolUse hook that puts an identical repeat of a fenced call to the person. Anything else,
 * and any input it cannot read, returns an empty result and changes nothing.
 */
export function createEffectFencePreToolUseHook(
  agentId: () => string | undefined,
  store: () => EffectFenceStore | null,
): (input: unknown) => Promise<Record<string, unknown>> {
  return async (raw) => {
    const input = raw as PreToolUseInput | null;
    const id = agentId();
    const fences = store();
    if (!id || !fences || input?.hook_event_name !== "PreToolUse" || !input.tool_name) return {};
    try {
      const operation = operationOfHook(input.tool_name, input.tool_input);
      const record = operation ? await fences.fenced(id, operation) : null;
      if (!record) return {};
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "ask",
          permissionDecisionReason:
            `This call was running when Amble restarted, so it may already have happened: ${record.summary}. ` +
            "Look its effect up first; approve only if it did not run.",
        },
      };
    } catch {
      return {};
    }
  };
}

let current: EffectFenceStore | null = null;

/** The daemon's fence store, set once at startup like the floor policy. */
export function setEffectFences(store: EffectFenceStore | null): void {
  current = store;
}

export function currentEffectFences(): EffectFenceStore | null {
  return current;
}
