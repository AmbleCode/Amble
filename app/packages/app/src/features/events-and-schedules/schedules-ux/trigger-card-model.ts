import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { ScheduleSummarySchema, type ScheduleSummary } from "@getpaseo/protocol/schedule/types";

/** Tool calls that create or change a schedule, by their unprefixed tool name. */
const TRIGGER_TOOLS = {
  create_schedule: "created",
  create_heartbeat: "created",
  schedule_message: "created",
  update_schedule: "updated",
  pause_schedule: "paused",
  resume_schedule: "resumed",
} as const;

export type ScheduleTriggerKind = (typeof TRIGGER_TOOLS)[keyof typeof TRIGGER_TOOLS];

export interface ScheduleTrigger {
  kind: ScheduleTriggerKind;
  scheduleId: string;
  /** What the tool reported, when it returned a schedule. Never used as the live state. */
  reported: ScheduleSummary | null;
}

/** `mcp__paseo__create_schedule`, `paseo.create_schedule` and `create_schedule` are one tool. */
export function scheduleToolLeaf(name: string): string {
  return name.split(/__|[.:/]/).pop() ?? name;
}

export function isScheduleTriggerTool(name: string): boolean {
  return Object.hasOwn(TRIGGER_TOOLS, scheduleToolLeaf(name));
}

function unwrapToolOutput(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (data.structuredContent) return data.structuredContent;
  if (Array.isArray(data.content) && data.content.length === 1) {
    const only = data.content[0] as { text?: unknown } | undefined;
    return unwrapToolOutput(only?.text);
  }
  return value;
}

function stringId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Reads a finished schedule tool call from the timeline. Returns null for any other tool, for a
 * call that has not completed, and when no schedule id can be established, so a card is never
 * drawn for a call whose schedule cannot be named.
 */
export function parseScheduleTrigger(
  toolName: string,
  status: string,
  detail: ToolCallDetail | undefined,
): ScheduleTrigger | null {
  const leaf = scheduleToolLeaf(toolName);
  if (!Object.hasOwn(TRIGGER_TOOLS, leaf) || status !== "completed") return null;
  if (detail?.type !== "unknown") return null;
  const kind = TRIGGER_TOOLS[leaf as keyof typeof TRIGGER_TOOLS];

  const output = unwrapToolOutput(detail.output);
  const parsed = ScheduleSummarySchema.safeParse(output);
  const reported = parsed.success ? parsed.data : null;
  const input = detail.input && typeof detail.input === "object" ? detail.input : null;
  const scheduleId = reported?.id ?? stringId((input as { id?: unknown } | null)?.id);
  if (!scheduleId) return null;
  return { kind, scheduleId, reported };
}

export type ScheduleLookup =
  | { status: "checking" }
  | { status: "host-unavailable" }
  | { status: "missing" }
  | { status: "found" };

/**
 * Whether the live schedule list can vouch for a schedule. `missing` is only claimed once the host
 * that owns it has answered; a loading list or a failed host is reported as itself.
 */
export function resolveScheduleLookup(input: {
  loadStatus: "connecting" | "loading" | "loaded";
  hostFailed: boolean;
  found: boolean;
}): ScheduleLookup {
  if (input.loadStatus !== "loaded") return { status: "checking" };
  if (input.found) return { status: "found" };
  if (input.hostFailed) return { status: "host-unavailable" };
  return { status: "missing" };
}
