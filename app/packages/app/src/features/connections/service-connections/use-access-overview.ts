import { useCallback } from "react";
import type { ChannelAgentConnectionStatus } from "@getpaseo/protocol/channel-agent";
import type { EventTriggerViewWire } from "@getpaseo/protocol/event-triggers";
import type { SlackAgentConnectionStatus } from "@getpaseo/protocol/slack-agent";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";

export interface PeerStarter {
  peerId: string;
  name: string;
  projectId: string | null;
}

/** Null means that source was not read, which is different from reading it and finding nothing. */
export interface AccessStarters {
  triggers: EventTriggerViewWire[] | null;
  slack: SlackAgentConnectionStatus[] | null;
  chat: ChannelAgentConnectionStatus[] | null;
  a2a: { enabled: boolean; peers: PeerStarter[] } | null;
}

/**
 * Reads what can start an agent from the owners that already hold it. Nothing is stored here and
 * nothing is changed; each read is refused by the computer for anyone who is not allowed it.
 */
export function useAccessOverview(serverId: string) {
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId);
  const online = useHostRuntimeIsConnected(serverId);
  const hasTriggers = useHostFeature(serverId, "eventTriggers");
  const hasSlack = useHostFeature(serverId, "slackAgent");
  const hasChat = useHostFeature(serverId, "channelAgents");
  const hasA2a = useHostFeature(serverId, "a2aChannel");
  const limitsSenders = useHostFeature(serverId, "eventTriggerSenders");

  const query = useFetchQuery<AccessStarters>({
    queryKey: ["access-overview", serverId, hasTriggers, hasSlack, hasChat, hasA2a],
    enabled: Boolean(visible && client && online),
    dataShape: "value",
    staleTimeMs: 0,
    queryFn: async () => {
      // One source that fails must not hide the others, or pass for an empty one.
      async function read<T>(offered: boolean, load: () => Promise<T>): Promise<T | null> {
        if (!offered) return null;
        try {
          return await load();
        } catch {
          return null;
        }
      }
      const [triggers, slack, chat, a2a] = await Promise.all([
        read(hasTriggers, async () => {
          const result = await client!.eventTriggers({ action: "list" });
          return result.triggers;
        }),
        read(hasSlack, async () => (await client!.listSlackAgentConnections()).connections),
        read(hasChat, async () => (await client!.listChannelAgentConnections()).connections),
        read(hasA2a, async () => {
          const status = await client!.getA2AStatus();
          return { enabled: status.enabled, peers: status.peers };
        }),
      ]);
      return { triggers, slack, chat, a2a };
    },
  });

  const { refetch } = query;
  const refresh = useCallback(() => void refetch(), [refetch]);
  return { starters: online ? (query.data ?? null) : null, limitsSenders, online, refresh };
}
