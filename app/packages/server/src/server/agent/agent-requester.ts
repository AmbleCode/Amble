import type { AgentToolRequester } from "@getpaseo/plugin/server";

const MAX_ENTRIES = 1024;

function remember<Value>(map: Map<string, Value>, key: string, value: Value): void {
  map.delete(key);
  map.set(key, value);
  if (map.size <= MAX_ENTRIES) return;
  const oldest = map.keys().next().value;
  if (oldest !== undefined) map.delete(oldest);
}

/**
 * Whose message each agent's turn is working on, so a plugin tool can refuse everyone but the
 * owner. Matched by message id, and unknown whenever that match is missing: a schedule, a wake-up
 * or another agent's prompt never counts as the person.
 */
export class AgentRequesters {
  private readonly messages = new Map<string, boolean>();
  private readonly current = new Map<
    string,
    { messageId: string | undefined; requester: AgentToolRequester }
  >();
  /** Agents with a message from someone else that no turn has picked up yet. */
  private readonly waitingOther = new Set<string>();

  /** A connected client sent this message. */
  clientMessage(agentId: string | null, messageId: string | undefined, owner: boolean): void {
    if (messageId) remember(this.messages, messageId, owner);
    if (agentId && !owner) this.waitingOther.add(agentId);
  }

  /** A turn starts working on this message. A subagent's own prompts follow its parent. */
  run(agentId: string, messageId: string | undefined, parentAgentId?: string | null): void {
    const previous = this.current.get(agentId);
    // A retry or account switch runs the same message again.
    if (messageId && previous?.messageId === messageId && !this.messages.has(messageId)) return;
    const owner = messageId ? this.messages.get(messageId) : undefined;
    if (messageId) this.messages.delete(messageId);
    let requester: AgentToolRequester;
    if (this.waitingOther.delete(agentId)) requester = "other";
    else if (owner !== undefined) requester = owner ? "owner" : "other";
    else requester = parentAgentId ? this.of(parentAgentId) : "unknown";
    remember(this.current, agentId, { messageId, requester });
  }

  /** A message joins the turn already running. It can lower trust, never raise it. */
  steer(agentId: string, messageId: string | undefined): void {
    if (this.of(agentId) !== "owner") return;
    const owner = messageId ? this.messages.get(messageId) : undefined;
    if (owner === true) return;
    remember(this.current, agentId, {
      messageId: this.current.get(agentId)?.messageId,
      requester: owner === false ? "other" : "unknown",
    });
  }

  of(agentId: string): AgentToolRequester {
    return this.current.get(agentId)?.requester ?? "unknown";
  }
}
