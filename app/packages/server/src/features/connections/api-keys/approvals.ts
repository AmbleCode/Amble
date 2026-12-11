// The owner's yes or no to one call, as a card on the agent's permission stream.
import { randomUUID } from "node:crypto";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentProvider,
} from "@getpaseo/protocol/agent-types";
import type { ApiCall } from "./request.js";
import type { ApprovalAnswer } from "./service.js";

const TTL_MS = 5 * 60_000;

export interface ApiKeyPromptManager {
  getAgent(agentId: string): { provider: AgentProvider } | null;
  publishSitePrompt(agentId: string, request: AgentPermissionRequest): Promise<void>;
  resolveSitePrompt(
    agentId: string,
    requestId: string,
    resolution: AgentPermissionResponse,
  ): Promise<void>;
}

interface Pending {
  agentId: string;
  resolve(answer: ApprovalAnswer): void;
  timer: ReturnType<typeof setTimeout>;
}

export class ApiKeyApprovals {
  private readonly pending = new Map<string, Pending>();

  constructor(private readonly manager: ApiKeyPromptManager) {}

  ask(input: { agentId: string; key: string; call: ApiCall }): Promise<ApprovalAnswer> {
    const { agentId, key, call } = input;
    const agent = this.manager.getAgent(agentId);
    if (!agent) return Promise.resolve("cancelled");
    const id = `api-key:${randomUUID()}`;
    const request: AgentPermissionRequest = {
      id,
      provider: agent.provider,
      name: "api_key_call",
      kind: "other",
      title: `Use your API key "${key}"?`,
      description: [`${call.method} ${call.url}`, call.body].filter(Boolean).join("\n"),
      actions: [
        { id: "approve", label: "Send", behavior: "allow", variant: "primary" },
        { id: "decline", label: "Don't send", behavior: "deny", variant: "secondary" },
      ],
    };
    return new Promise<ApprovalAnswer>((resolve) => {
      const timer = setTimeout(() => this.settle(id, "expired"), TTL_MS);
      this.pending.set(id, { agentId, resolve, timer });
      this.manager.publishSitePrompt(agentId, request).catch(() => this.settle(id, "cancelled"));
    });
  }

  /**
   * A client's answer. Returns the response to echo, or null when the request is not one of
   * these. Only the owner's own app can allow; anyone may decline.
   */
  respond(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
    responder: { owner?: boolean },
  ): AgentPermissionResponse | null {
    if (this.pending.get(requestId)?.agentId !== agentId) return null;
    const allow = response.behavior === "allow" && response.selectedActionId === "approve";
    if (allow && responder.owner !== true) {
      return { behavior: "deny", message: "Only the owner of this computer can allow this." };
    }
    this.settle(requestId, allow ? "approved" : "declined");
    return allow
      ? { behavior: "allow", selectedActionId: "approve" }
      : { behavior: "deny", selectedActionId: "decline" };
  }

  private settle(id: string, answer: ApprovalAnswer): void {
    const entry = this.pending.get(id);
    if (!entry) return;
    this.pending.delete(id);
    clearTimeout(entry.timer);
    void this.manager
      .resolveSitePrompt(
        entry.agentId,
        id,
        answer === "approved"
          ? { behavior: "allow", selectedActionId: "approve" }
          : { behavior: "deny", selectedActionId: "decline" },
      )
      .catch(() => undefined);
    entry.resolve(answer);
  }
}
