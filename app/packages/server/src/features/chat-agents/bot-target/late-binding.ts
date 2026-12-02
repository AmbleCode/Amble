import type { BotsPagesService } from "../../agent-session/bots/pages/index.js";
import type { BotsRunAuditService } from "../../agent-session/bots/run-audit/index.js";
import type { BotsRuntimeService } from "../../agent-session/bots/runtime/index.js";
import type { ChannelBotAuditInput } from "./execution.js";

/** What the Bots composition supplies once it exists. */
export interface ChannelBotTargetBotsPorts {
  isBot(agentId: string, dotId: string): Promise<boolean>;
  assertBotsRunning(agentId: string): Promise<void>;
  audit(input: ChannelBotAuditInput): Promise<void>;
}

/**
 * Chat execution is built before the Bots composition. Until `bind` is called, and after `unbind`,
 * no conversation is a Bot and nothing is audited, so every Bot-targeted message is refused.
 */
export function createChannelBotTargetBinding() {
  let ports: ChannelBotTargetBotsPorts | null = null;
  const current = () => {
    if (!ports) throw new Error("CHANNEL_BOTS_UNAVAILABLE");
    return ports;
  };
  return {
    bind(next: ChannelBotTargetBotsPorts) {
      ports = next;
    },
    unbind() {
      ports = null;
    },
    ports: {
      isBot: async (agentId: string, dotId: string) =>
        ports ? ports.isBot(agentId, dotId) : false,
      assertBotsRunning: (agentId: string) => current().assertBotsRunning(agentId),
      audit: (input: ChannelBotAuditInput) => current().audit(input),
    } satisfies ChannelBotTargetBotsPorts,
  };
}
export type ChannelBotTargetBinding = ReturnType<typeof createChannelBotTargetBinding>;

/** The Bots owners this route asks, as the Bots composition already holds them. */
export interface ChannelBotTargetBotsOwners {
  agentScope(agentId: string): Promise<{ active: boolean } | null>;
  pages: Pick<BotsPagesService, "execute">;
  runtime: Pick<BotsRuntimeService, "assertOwnerRunning">;
  audit: Pick<BotsRunAuditService, "startRun">;
}

/**
 * A chat connection may name a Bot only while that agent is an active conversation bound to that
 * Bot, with the Bots runtime running; each message writes a webhook audit row first. Returns the
 * call that unbinds on host disposal.
 */
export function bindChannelBotTargetToBots(
  binding: ChannelBotTargetBinding | undefined,
  owners: ChannelBotTargetBotsOwners,
): () => void {
  if (!binding) return () => {};
  binding.bind({
    isBot: async (agentId, dotId) => {
      if (!(await owners.agentScope(agentId))?.active) return false;
      const result = await owners.pages.execute(
        { ownerId: "owner", actor: "owner", authorize: async () => true },
        { action: "list_bindings" },
      );
      return (
        result.type === "bindings" &&
        result.bindings.some((item) => item.agentId === agentId && item.dotId === dotId)
      );
    },
    assertBotsRunning: () => owners.runtime.assertOwnerRunning("owner"),
    audit: async (entry) => {
      await owners.audit.startRun({
        botId: entry.agentId,
        initiator: { kind: "webhook", sourceId: entry.connectionId },
        action: `chat_message:${entry.platform}`,
      });
    },
  });
  return () => binding.unbind();
}
