// What an approval card says about a request. Based on Hermes Agent approval/boundary.py and
// `bea5bf63e`, `67ed59291`, `66b91067d` (MIT, Copyright (c) 2025 Nous Research), changed for Amble's
// permission requests, sandboxed tools and shared chats.
//
// Every fact is a host report labelled by how the host knows it: `verified` (checked for this call:
// the command runs in this very process), `configured` (read from settings, not probed: a sandbox's
// folders and network), or `unknown`. A native provider command is not claimed to be sandboxed or
// unsandboxed beyond where it runs: the provider may apply its own limits that Amble does not read.
import os from "node:os";
import path from "node:path";
// The settings are tiny and read per card, in the manager's synchronous permission path.
// oxlint-disable-next-line paseo/no-sync-io
import { readFileSync } from "node:fs";
import {
  APPROVAL_FACTS_KEY,
  approvalFactsOf,
  type ApprovalFacts,
  type ApprovalRunsOn,
} from "@getpaseo/protocol/approval-facts";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "../../../server/agent/agent-sdk-types.js";
import { isOneTimeAction, shellCommandOf } from "../dangerous-commands/floor.js";
import { readSandboxToolsConfig } from "../sandbox-tools/config.js";
import { sandboxMountTargets } from "../sandbox-tools/manager.js";
import { recipientSignature, scanRecipients } from "./recipients.js";

export const APPROVAL_CARD_SETTINGS_FILE = "approval-cards.json";

export interface CardFactsContext {
  /** This computer's Amble home. */
  home: string;
  /** This computer's name; defaults to the operating system's. */
  hostName?: string;
}

/**
 * `sharedChatAlways` in `approval-cards.json`: a shared chat keeps the "Always" answers for the
 * owner unless this is set to false (Hermes `approvals.shared_chat_always`, default true, `67ed59291`).
 * Absent or unreadable means the card keeps them.
 */
export function sharedChatAlways(home: string): boolean {
  try {
    const parsed: unknown = JSON.parse(
      readFileSync(path.join(home, APPROVAL_CARD_SETTINGS_FILE), "utf8"),
    );
    return (parsed as { sharedChatAlways?: unknown } | null)?.sharedChatAlways !== false;
  } catch {
    return true;
  }
}

function toolLeaf(name: string): string {
  return name.split(/__|[.:/]/).pop() ?? name;
}

const OTHER_COMPUTER_TOOLS = new Set([
  "work_computer_run_command",
  "work_computer_read_file",
  "work_computer_write_file",
  "work_computer_edit_file",
  "work_computer_list_files",
  "work_computer_search_files",
]);

/** Where a command or file tool runs, and what a sandbox can reach. Null for any other tool. */
export function runsOnFor(
  request: AgentPermissionRequest,
  context: CardFactsContext,
): ApprovalRunsOn | null {
  if (request.kind !== "tool") return null;
  const leaf = toolLeaf(request.name);
  if (OTHER_COMPUTER_TOOLS.has(leaf)) {
    const computer = request.input?.computer;
    return {
      where: "other_computer",
      ...(typeof computer === "string" && computer ? { computerName: computer.slice(0, 200) } : {}),
      source: "configured",
    };
  }
  if (leaf === "sandbox_exec") {
    const read = readSandboxToolsConfig(context.home);
    if (!read.ok) {
      return {
        where: "sandbox",
        source: "unknown",
        files: { scope: "unknown", source: "unknown" },
        network: { policy: "unknown", source: "unknown" },
      };
    }
    return {
      where: "sandbox",
      source: "configured",
      files: {
        scope: "listed",
        paths: sandboxMountTargets(read.config).slice(0, 20),
        source: "configured",
      },
      network: {
        policy: read.config.network.trim().toLowerCase() === "none" ? "off" : "on",
        source: "configured",
      },
    };
  }
  if (shellCommandOf(request) !== null) {
    return {
      where: "this_computer",
      computerName: (context.hostName ?? os.hostname()).slice(0, 200),
      source: "verified",
    };
  }
  return null;
}

function isConnectorLike(request: AgentPermissionRequest): boolean {
  return request.mcp !== undefined || request.name.startsWith("mcp__");
}

/**
 * Computes the card's facts and writes them to `request.metadata.approvalFacts`. In a shared chat it
 * also removes the answers that are remembered, when the owner turned them off. Never throws, never
 * changes whether the request is shown, and is safe to run twice.
 */
export function annotateApprovalFacts(
  request: AgentPermissionRequest,
  context: CardFactsContext,
): void {
  try {
    const facts: ApprovalFacts = {};
    const runsOn = runsOnFor(request, context);
    if (runsOn) facts.runsOn = runsOn;
    if (request.kind === "tool" && isConnectorLike(request)) {
      const scan = scanRecipients(request.input);
      if (scan.recipients.length > 0) {
        facts.recipients = scan.recipients;
        if (scan.cut) facts.recipientsCut = true;
      }
    }
    if (request.metadata?.workspaceShare === true) {
      const always = sharedChatAlways(context.home);
      facts.sharedChat = { answerBy: "owner", always };
      if (!always) {
        delete request.suggestions;
        if (request.actions) request.actions = request.actions.filter(isOneTimeAction);
      }
    }
    if (Object.keys(facts).length > 0) {
      request.metadata = { ...request.metadata, [APPROVAL_FACTS_KEY]: facts };
    }
  } catch {
    // A fault here must not drop or hide a permission request.
  }
}

/** A remembered answer to a shared-chat card that offered none is narrowed to a one-time allow. */
export function clampSharedChatResponse(
  request: AgentPermissionRequest,
  response: AgentPermissionResponse,
): AgentPermissionResponse {
  const shared = approvalFactsOf(request.metadata)?.sharedChat;
  if (!shared || shared.always || response.behavior !== "allow") return response;
  const { updatedPermissions: _dropped, ...rest } = response;
  void _dropped;
  if (rest.selectedActionId) {
    const chosen = request.actions?.find((action) => action.id === rest.selectedActionId);
    if (!chosen || !isOneTimeAction(chosen)) {
      const once = request.actions?.find((a) => a.behavior === "allow" && isOneTimeAction(a));
      if (once) rest.selectedActionId = once.id;
      else delete rest.selectedActionId;
    }
  }
  return rest;
}

export const APPROVAL_TARGET_CHANGED = "APPROVAL_TARGET_CHANGED";

/**
 * An allow is for the call the card showed. When the card listed recipients, an answer that
 * carries replacement input may not change who the call sends to. Returns the refusal, or null.
 */
export function changedApprovedTarget(
  request: AgentPermissionRequest,
  response: AgentPermissionResponse,
): string | null {
  if (response.behavior !== "allow" || !response.updatedInput) return null;
  if (!approvalFactsOf(request.metadata)?.recipients) return null;
  if (recipientSignature(response.updatedInput) === recipientSignature(request.input)) return null;
  return `${APPROVAL_TARGET_CHANGED}: This approval is for the recipients the card showed. Ask the agent to make a new request for a different recipient.`;
}

/**
 * The permission requests this host has already answered, so an answer is used once. A second
 * answer to the same request is refused, never forwarded: an approval cannot be replayed.
 */
export class AnsweredRequests {
  private readonly byAgent = new Map<string, Set<string>>();
  constructor(private readonly perAgent = 256) {}

  was(agentId: string, requestId: string): boolean {
    return this.byAgent.get(agentId)?.has(requestId) ?? false;
  }

  mark(agentId: string, requestId: string): void {
    const set = this.byAgent.get(agentId) ?? new Set<string>();
    this.byAgent.set(agentId, set);
    set.add(requestId);
    while (set.size > this.perAgent) set.delete(set.values().next().value as string);
  }

  forget(agentId: string): void {
    this.byAgent.delete(agentId);
  }
}

export const PERMISSION_ALREADY_ANSWERED = "PERMISSION_ALREADY_ANSWERED";
