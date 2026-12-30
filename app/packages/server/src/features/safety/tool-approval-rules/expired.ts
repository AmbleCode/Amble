// Save a rule from a prompt that already ended unanswered. Based on Hermes Agent
// approval/expired_rules.py (MIT, Copyright (c) 2025 Nous Research) at commit 0b5663e34, changed for
// Amble's allow rules.
//
// A prompt that was refused for want of an answer, or that ended with its turn, is over: its call was
// not run and its waiting tool call has returned. Its card may still be on screen, and the person who
// missed the window may want the answer they would have given ("always allow this") to apply to the
// NEXT request. This module keeps that possible without reopening the old one. It holds no callable:
// nothing here can resume the old action. Records live in this process only: at most 8 per chat, 256
// chats and 30 minutes each, pruned as records are added and read.
import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import type {
  ExpiredApproval,
  ToolApprovalSaveStatus,
} from "@getpaseo/protocol/tool-approval-rules";
import { dangerousCommandOf, shellCommandOf } from "../dangerous-commands/floor.js";
import { parseToolRule } from "./rules.js";
import { displayInvocation, evaluateRequestRules, toolNamesOf, toolWrapperOf } from "./seam.js";
import { putToolRule, readToolRules } from "./store.js";

const PER_CHAT = 8;
const MAX_CHATS = 256;
const TTL_MS = 30 * 60 * 1000;
const PERSISTENT_ACTION = /always|session|remember|persist|forever|project|user/i;

interface Record_ {
  expired: ExpiredApproval;
  names: string[];
  input: Record<string, unknown>;
  wrapper?: ReturnType<typeof toolWrapperOf>;
  state: "expired" | "saving" | "saved";
}

const ledger = new Map<string, Map<string, Record_>>();

/** `*`, `?` and `[` in a literal value, escaped so the rule matches exactly that text. */
function escapeGlob(text: string): string {
  return text.replace(/[*?[]/g, (ch) => `[${ch}]`);
}

/**
 * The allow rule an "always" answer would have saved, or null when no narrow rule is safe: only a
 * tool request, only when "always" was on offer, never a dangerous command, never in a shared chat.
 */
export function ruleProposal(request: AgentPermissionRequest): string | null {
  if (request.kind !== "tool") return null;
  if (dangerousCommandOf(request) || request.metadata?.workspaceShare === true) return null;
  const alwaysOffered =
    (request.suggestions?.length ?? 0) > 0 ||
    (request.actions ?? []).some((a) => a.behavior === "allow" && PERSISTENT_ACTION.test(a.id));
  if (!alwaysOffered) return null;
  const command = shellCommandOf(request);
  const proposal =
    command === null ? request.name : `${request.name}(command=${escapeGlob(command.trim())})`;
  try {
    parseToolRule(proposal, "allow");
  } catch {
    return null;
  }
  return proposal.length <= 500 ? proposal : null;
}

export function recordExpiredPrompt(
  agentId: string,
  request: AgentPermissionRequest,
  now: number = Date.now(),
): void {
  const proposal = ruleProposal(request);
  if (!proposal) return;
  prune(now);
  const records = ledger.get(agentId) ?? new Map<string, Record_>();
  ledger.delete(agentId);
  ledger.set(agentId, records);
  records.set(request.id, {
    expired: {
      agentId,
      requestId: request.id,
      tool: request.name.slice(0, 300),
      invocation: displayInvocation(request.name, request.input ?? {}).slice(0, 800),
      proposal,
      expiredAt: now,
    },
    names: toolNamesOf(request),
    input: { ...request.input },
    wrapper: toolWrapperOf(request),
    state: "expired",
  });
  while (records.size > PER_CHAT) records.delete(records.keys().next().value as string);
  while (ledger.size > MAX_CHATS) ledger.delete(ledger.keys().next().value as string);
}

function prune(now: number): void {
  for (const [agentId, records] of ledger) {
    for (const [requestId, record] of records) {
      if (now - record.expired.expiredAt > TTL_MS) records.delete(requestId);
    }
    if (records.size === 0) ledger.delete(agentId);
  }
}

export function listExpiredPrompts(now: number = Date.now()): ExpiredApproval[] {
  prune(now);
  const out: ExpiredApproval[] = [];
  for (const records of ledger.values()) {
    for (const record of records.values()) {
      if (record.state === "expired") out.push(record.expired);
    }
  }
  return out;
}

export function forgetExpiredPrompts(agentId: string): void {
  ledger.delete(agentId);
}

export function resetExpiredPromptsForTest(): void {
  ledger.clear();
}

/**
 * Saves the expired request's proposal as an allow rule for next time. Never runs the old call.
 * The record is spent only once the write landed, so a repeat cannot act on it again and a failed
 * write can be retried. A current deny or ask rule that matches the call still outranks the saved
 * allow, so a saved rule never loosens the owner's stricter ones.
 */
export async function saveExpiredAsRule(
  home: string,
  agentId: string,
  requestId: string,
  now: number = Date.now(),
): Promise<{ status: ToolApprovalSaveStatus; rule?: string }> {
  prune(now);
  const record = ledger.get(agentId)?.get(requestId);
  if (!record) return { status: "unknown" };
  if (record.state === "saving") return { status: "not_saved" };
  const { proposal } = record.expired;
  const read = readToolRules(home);
  if (read.fileState === "unreadable") return { status: "not_saved" };
  const current = evaluateRequestRules(read.rules, record.names, record.input, record.wrapper);
  if (current.verb === "deny" || current.verb === "ask") return { status: "not_allowed" };
  if (read.entries.some(([key, verb]) => key === proposal && verb === "allow")) {
    record.state = "saved";
    return { status: "already_covered", rule: proposal };
  }
  record.state = "saving";
  const result = await putToolRule(home, proposal, "allow");
  if (!result.ok) {
    record.state = "expired";
    return { status: "not_saved" };
  }
  record.state = "saved";
  return { status: "saved", rule: proposal };
}
