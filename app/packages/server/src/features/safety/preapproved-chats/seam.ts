// The permission seam for pre-approved-only chats. Based on Hermes Agent approval/gate.py
// `_human_decision` and approval/preapproved.py (MIT, Copyright (c) 2025 Nous Research) at commit
// 7978c0979, changed for Amble's permission requests.
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "../../../server/agent/agent-sdk-types.js";
import { shellCommandOf } from "../dangerous-commands/floor.js";
import type { PreapprovedChats } from "./state.js";

/** The kinds of request that ask a person to approve an action. Questions and Amble's own prompts are not. */
const APPROVAL_KINDS = new Set<AgentPermissionRequest["kind"]>(["tool", "plan", "mode"]);

export type PreapprovedDecision =
  | { kind: "none" }
  | {
      kind: "refuse";
      response: AgentPermissionResponse;
      /** One line for the chat's timeline. */
      notice: string;
    };

function describe(request: AgentPermissionRequest): { kind: string; target: string } {
  const command = shellCommandOf(request);
  if (command !== null) return { kind: "command", target: command };
  if (request.kind === "plan") return { kind: "plan", target: request.title ?? request.name };
  if (request.kind === "mode")
    return { kind: "mode change", target: request.title ?? request.name };
  const input =
    request.input && Object.keys(request.input).length > 0 ? JSON.stringify(request.input) : "";
  return { kind: "tool call", target: `${request.name} ${input}`.trim() };
}

/**
 * A chat in pre-approved-only mode never asks: anything that reaches this point needs an answer, so
 * it is refused and listed. Earlier grants never get here (the provider answers them), and the
 * stricter owner rules run before this.
 */
export function refuseWhilePreapprovedOnly(
  chats: PreapprovedChats,
  agentId: string,
  request: AgentPermissionRequest,
): PreapprovedDecision {
  if (!APPROVAL_KINDS.has(request.kind) || !chats.isActive(agentId)) return { kind: "none" };
  const { kind, target } = describe(request);
  const message = chats.refuse(agentId, kind, target);
  if (message === null) return { kind: "none" };
  const shown = chats.report(agentId).items.at(-1)?.target ?? "";
  return {
    kind: "refuse",
    response: { behavior: "deny", message },
    notice: `Skipped without asking (this chat runs only pre-approved actions): ${kind}: ${shown}`,
  };
}
