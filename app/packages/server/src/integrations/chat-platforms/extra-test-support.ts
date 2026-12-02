import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import type { ChannelDelivery } from "../../features/chat-agents/channel-agent/index.js";

export function connection(
  patch: Partial<ChannelAgentConnectionConfig> & Pick<ChannelAgentConnectionConfig, "credentials">,
): ChannelAgentConnectionConfig {
  return {
    connectionId: "bot-1",
    platform: patch.credentials.platform,
    provider: "claude",
    mode: "chat",
    projectId: null,
    allowedUserIds: ["alice"],
    allowedChannelIds: ["room"],
    enabled: true,
    ...patch,
  };
}
export function collector() {
  const deliveries: ChannelDelivery[] = [];
  return {
    deliveries,
    onMessage: async (delivery: ChannelDelivery) => {
      deliveries.push(delivery);
    },
  };
}
export const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
export const until = async (predicate: () => boolean) => {
  for (let i = 0; i < 400 && !predicate(); i++) await new Promise((r) => setTimeout(r, 5));
  if (!predicate()) throw new Error("condition not reached");
};
