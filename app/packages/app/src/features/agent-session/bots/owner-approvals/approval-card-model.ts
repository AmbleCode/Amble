import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { SongOwnerApprovalRow } from "@getpaseo/protocol/song-owner-approvals";

/**
 * Like the schedule card, an approval card is keyed by the tool that was called and its input, and
 * its text, buttons and state always come from the host's current list of pending approvals. The
 * tool's own result only helps pin down which request it was; the card never depends on it.
 */
export interface OwnerApprovalRequest {
  approvalId: string;
  /** From the tool result; used only to tell "expired" from "decided elsewhere". */
  expiresAt: number;
}

/** What a call asked the owner to approve, read from the tool name and input alone. */
export interface OwnerApprovalIntent {
  /** The Bot the change is for, or null for a change to Bots as a whole. */
  targetBotId: string | null;
  /** Request kinds this tool can prepare; null accepts any kind for the target. */
  kinds: ReadonlyArray<SongOwnerApprovalRow["kind"]> | null;
}

const APPROVAL_ID = /^[A-Za-z0-9_.:-]{1,120}$/;
const MAX_DEPTH = 6;

/** `mcp__amble__assign_bot`, `amble.assign_bot` and `assign_bot` are one tool. */
export function approvalToolLeaf(name: string): string {
  return name.split(/__|[.:/]/).pop() ?? name;
}

/**
 * Providers hand a tool result back in several shapes: a JSON string, the structured object, an MCP
 * `{ content: [{ type: "text", text }] }` wrapper, a bare array of those text blocks, or one of those
 * nested under `output` or `result`. Search them all for the one object that names the request.
 */
function findAwaitingApproval(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > MAX_DEPTH || value === null || value === undefined) return null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text.startsWith("{") && !text.startsWith("[")) return null;
    try {
      return findAwaitingApproval(JSON.parse(text), depth + 1);
    } catch {
      return null;
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findAwaitingApproval(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.status === "awaiting_owner_approval") return record;
  for (const key of ["structuredContent", "content", "output", "result", "text"]) {
    const found = findAwaitingApproval(record[key], depth + 1);
    if (found) return found;
  }
  return null;
}

/** The exact request a finished tool call reported, or null when its result does not name one. */
export function parseOwnerApprovalRequest(
  status: string,
  detail: ToolCallDetail | undefined,
): OwnerApprovalRequest | null {
  // Any detail type: the provider decides how an MCP tool result is presented.
  if (status !== "completed" || !detail) return null;
  const result = findAwaitingApproval(detail);
  if (!result) return null;
  const { approvalId, expiresAt } = result;
  if (typeof approvalId !== "string" || !APPROVAL_ID.test(approvalId)) return null;
  if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt) || expiresAt < 0) return null;
  return { approvalId, expiresAt };
}

function inputRecord(detail: ToolCallDetail | undefined): Record<string, unknown> | null {
  const input = (detail as { input?: unknown } | undefined)?.input;
  if (input && typeof input === "object" && !Array.isArray(input))
    return input as Record<string, unknown>;
  if (typeof input === "string") {
    try {
      const parsed: unknown = JSON.parse(input);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
        return parsed as Record<string, unknown>;
    } catch {
      /* not JSON: no intent */
    }
  }
  return null;
}

const nonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

/**
 * Tools that prepare a change for the owner only when the input widens access: a Space grant, a
 * computer grant, or resuming Bots. Anything else (a project move, a pause) never waits for the owner,
 * so it gets no card.
 */
export function deriveOwnerApprovalIntent(
  toolName: string,
  status: string,
  detail: ToolCallDetail | undefined,
): OwnerApprovalIntent | null {
  if (status === "running" || status === "failed") return null;
  const input = inputRecord(detail);
  if (!input) return null;
  switch (approvalToolLeaf(toolName)) {
    case "assign_bot": {
      const grants = Array.isArray(input.authorizeSpaceIds) && input.authorizeSpaceIds.length > 0;
      if (!nonEmptyString(input.agentId) || !(nonEmptyString(input.spaceId) || grants)) return null;
      return { targetBotId: input.agentId, kinds: ["grant_space"] };
    }
    case "set_bot_computer_grant":
      if (!nonEmptyString(input.agentId) || input.enabled !== true) return null;
      return { targetBotId: input.agentId, kinds: ["grant_computer"] };
    case "set_bot_computer_policy":
      if (!nonEmptyString(input.agentId)) return null;
      return { targetBotId: input.agentId, kinds: null };
    case "set_bots_runtime_paused":
      return input.paused === false ? { targetBotId: null, kinds: ["resume_runtime"] } : null;
    default:
      return null;
  }
}

export type OwnerApprovalCardState =
  /** Nothing to show: no pending request matches and the call did not name one. */
  | { kind: "none" }
  /** First read of the host's list is still in flight. */
  | { kind: "checking" }
  /** The host could not be asked (offline, older host, not the owner). No buttons are offered. */
  | { kind: "unavailable" }
  | { kind: "pending"; row: SongOwnerApprovalRow }
  | { kind: "approved" }
  | { kind: "declined" }
  | { kind: "expired" }
  /** No longer waiting, and the host does not say whether it was approved or declined. */
  | { kind: "settled" };

/** The pending request a call refers to: by id when it named one, else the newest match by intent. */
function matchRow(
  rows: readonly SongOwnerApprovalRow[],
  request: OwnerApprovalRequest | null,
  intent: OwnerApprovalIntent | null,
  now: number,
): SongOwnerApprovalRow | null {
  if (request) return rows.find((row) => row.id === request.approvalId) ?? null;
  if (!intent) return null;
  let best: SongOwnerApprovalRow | null = null;
  for (const row of rows) {
    if (row.expiresAt <= now || row.targetBotId !== intent.targetBotId) continue;
    if (intent.kinds && !intent.kinds.includes(row.kind)) continue;
    if (!best || row.createdAt > best.createdAt) best = row;
  }
  return best;
}

export function resolveOwnerApprovalState(input: {
  request: OwnerApprovalRequest | null;
  intent: OwnerApprovalIntent | null;
  /** The host's pending approvals, or null before the first read. */
  rows: readonly SongOwnerApprovalRow[] | null;
  readFailed: boolean;
  /** What this card's own Approve or Decline returned, if it was used. */
  decided: "approved" | "declined" | null;
  now: number;
}): OwnerApprovalCardState {
  if (input.decided) return { kind: input.decided };
  // A call that never named a request shows a card only while one is really waiting for it.
  const named = input.request !== null;
  if (input.rows === null) {
    if (!named) return { kind: "none" };
    return input.readFailed ? { kind: "unavailable" } : { kind: "checking" };
  }
  const row = matchRow(input.rows, input.request, input.intent, input.now);
  if (row) return row.expiresAt <= input.now ? { kind: "expired" } : { kind: "pending", row };
  if (!input.request) return { kind: "none" };
  return input.now >= input.request.expiresAt ? { kind: "expired" } : { kind: "settled" };
}

/** Only a request that can still change is worth polling for. */
export function ownerApprovalNeedsPolling(state: OwnerApprovalCardState): boolean {
  return state.kind === "checking" || state.kind === "pending";
}

/** Sent to the agent that prepared a request that expired before the owner decided. */
export const OWNER_APPROVAL_ASK_AGAIN_MESSAGE =
  "The approval request you prepared expired before I could decide. Please prepare the same change again so I can approve it.";
