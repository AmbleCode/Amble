import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { BotConnectionAction, BotConnectionTarget } from "@getpaseo/protocol/bot-connections";

/**
 * A connection action the Bot prepared and the host is holding for the Owner (ADR-0108, ADR-0160).
 * Like the other approval card it is found by the tool that was called, and its text, buttons and
 * state always come from the host's current record, never from the old tool result.
 */
export interface HeldConnectionAction {
  actionId: string;
  digest: string;
  target: BotConnectionTarget;
  /** From the tool result; used only to tell "expired" from "answered elsewhere". */
  expiresAt: number;
}

export type ConnectionAnswer = "once" | "conversation" | "always";
export type ConnectionActionKind = NonNullable<BotConnectionAction["kind"]>;

const ID = /^[A-Za-z0-9_.:-]{1,120}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const MAX_DEPTH = 6;

/** `mcp__amble__prepare_bot_connection_action` and `prepare_bot_connection_action` are one tool. */
export function connectionToolLeaf(name: string): string {
  return name.split(/__|[.:/]/).pop() ?? name;
}

function findAction(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > MAX_DEPTH || value === null || value === undefined) return null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text.startsWith("{") && !text.startsWith("[")) return null;
    try {
      return findAction(JSON.parse(text), depth + 1);
    } catch {
      return null;
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findAction(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    record.type === "action" &&
    record.action &&
    typeof record.action === "object" &&
    !Array.isArray(record.action)
  )
    return record.action as Record<string, unknown>;
  for (const key of ["structuredContent", "content", "output", "result", "text"]) {
    const found = findAction(record[key], depth + 1);
    if (found) return found;
  }
  return null;
}

const text = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

/** The held action a finished `prepare_bot_connection_action` call reported, or null. */
export function parseHeldConnectionAction(
  toolName: string,
  status: string,
  detail: ToolCallDetail | undefined,
): HeldConnectionAction | null {
  if (connectionToolLeaf(toolName) !== "prepare_bot_connection_action") return null;
  if (status !== "completed" || !detail) return null;
  const action = findAction(detail);
  if (!action || action.status !== "pending" || action.requiresApproval !== true) return null;
  const { id, digest, target, expiresAt } = action;
  if (typeof id !== "string" || !ID.test(id)) return null;
  if (typeof digest !== "string" || !DIGEST.test(digest)) return null;
  if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt) || expiresAt < 0) return null;
  const t = target as Record<string, unknown> | null;
  if (!t || typeof t !== "object") return null;
  if (!text(t.agentId, 120) || !text(t.dotId, 120) || !text(t.workspaceId, 4096)) return null;
  return {
    actionId: id,
    digest,
    target: { agentId: t.agentId, dotId: t.dotId, workspaceId: t.workspaceId },
    expiresAt,
  };
}

export type ConnectionCardState =
  | { kind: "checking" }
  /** The host could not be asked. No buttons are offered. */
  | { kind: "offline" }
  | { kind: "failed"; code: string }
  | { kind: "pending"; action: BotConnectionAction; answers: readonly ConnectionAnswer[] }
  /** This card's own answer, and what came of the run. */
  | { kind: "allowed"; answer: ConnectionAnswer; outcome: "done" | "unknown" | "failed" }
  | { kind: "denied" }
  | { kind: "expired" }
  /** No longer waiting and the card did not answer it: another place answered, or it ran. */
  | { kind: "settled"; outcome: "done" | "unknown" | "other" };

/** What the host's record says came of an approved run. */
export function outcomeOf(action: BotConnectionAction): "done" | "unknown" | "failed" {
  if (action.status === "result") return action.result?.isError ? "failed" : "done";
  if (action.status === "unknown" || action.code) return "unknown";
  return "done";
}

/**
 * The answers to draw: exactly what the host offered for this held action, and only "once" when the
 * host did not say. A host sends `answers` only when it keeps standing answers and the client advertised
 * support, so its presence is the negotiation (no separate host feature flag). The host
 * enforces the same rule; the card only avoids drawing a button that would be refused.
 */
export function offeredAnswers(
  action: Pick<BotConnectionAction, "answers">,
): readonly ConnectionAnswer[] {
  if (!action.answers || action.answers.length === 0) return ["once"];
  const offered = new Set<ConnectionAnswer>(action.answers);
  offered.add("once");
  return (["once", "conversation", "always"] as const).filter((answer) => offered.has(answer));
}

export function resolveConnectionCardState(input: {
  /** The host's current record, or null before the first read. */
  action: BotConnectionAction | null;
  readError: string | null;
  /** What this card's own answer returned, if it was used. */
  decided: { answer: ConnectionAnswer | "deny"; action: BotConnectionAction | null } | null;
  now: number;
}): ConnectionCardState {
  const { action, readError, decided, now } = input;
  if (decided) {
    if (decided.answer === "deny") return { kind: "denied" };
    return {
      kind: "allowed",
      answer: decided.answer,
      outcome: decided.action ? outcomeOf(decided.action) : "done",
    };
  }
  if (!action) {
    if (readError)
      return readError === "BOT_CONNECTIONS_UNAVAILABLE"
        ? { kind: "offline" }
        : { kind: "failed", code: readError };
    return { kind: "checking" };
  }
  if (action.status === "pending") {
    if (action.expiresAt <= now) return { kind: "expired" };
    if (action.code === "BOT_CONNECTIONS_CHANGED") return { kind: "failed", code: action.code };
    return {
      kind: "pending",
      action,
      answers: offeredAnswers(action),
    };
  }
  if (action.status === "declined") return { kind: "denied" };
  if (action.status === "expired") return { kind: "expired" };
  if (action.status === "result" || action.status === "unknown")
    return { kind: "settled", outcome: action.status === "result" ? "done" : "unknown" };
  // `ready` or `running`: answered elsewhere, or a standing answer let it through.
  return { kind: "settled", outcome: "other" };
}

/** Only a request that can still change is worth polling for. */
export const connectionCardNeedsPolling = (state: ConnectionCardState) =>
  state.kind === "checking" || state.kind === "pending";

/** Sent to the agent that prepared an action that expired before the Owner answered. */
export const CONNECTION_ASK_AGAIN_MESSAGE =
  "The approval request you prepared expired before I could answer. Please prepare the same action again so I can decide.";

/** A bounded preview of the exact arguments the Owner is allowing. Never the whole payload. */
export function previewArguments(args: Record<string, unknown>): string {
  try {
    // Never shortened: the owner approves all of it. Short fields (a recipient, a path) go first
    // so a long body does not push them out of the first screen.
    const size = (value: unknown) => JSON.stringify(value)?.length ?? 0;
    const ordered = Object.entries(args).sort(([, a], [, b]) => size(a) - size(b));
    return JSON.stringify(Object.fromEntries(ordered), null, 2);
  } catch {
    return "{}";
  }
}
