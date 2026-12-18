import { useCallback, useMemo } from "react";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useFetchQuery } from "@/data/query";
import { channelPlatformName } from "@/features/chat-agents/channel-agent";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { connectedItems, type ConnectedItem } from "./connected-model";
import { usePasswordManagerStatus } from "./password-managers";
import { useSiteLogins } from "./saved-sign-ins";

/** A chat app comes online, or a password manager locks again, without this page doing anything. */
const REFRESH_MS = 10_000;

export interface ConnectedItems {
  items: ConnectedItem[];
  /** Something has not answered yet, so a count would be short. */
  checking: boolean;
  /** Something could not be read; it may be connected. */
  unchecked: boolean;
  refresh: () => void;
}

interface Read {
  data?: unknown;
  isError: boolean;
  refetch: () => unknown;
}

/** One read of a source the computer offers. */
function useHostRead<T>(input: {
  source: string;
  serverId: string;
  enabled: boolean;
  queryFn: () => Promise<T>;
}) {
  return useFetchQuery({
    queryKey: ["connections-connected", input.source, input.serverId],
    enabled: input.enabled,
    dataShape: "value",
    staleTimeMs: 5_000,
    refetchInterval: REFRESH_MS,
    retry: false,
    queryFn: input.queryFn,
  });
}

/**
 * Everything connected on this page besides the app cards, read from each feature's own host
 * request. None of them returns a secret.
 */
export function useConnectedItems(serverId: string): ConnectedItems {
  const client = useHostRuntimeClient(serverId);
  const online = useHostRuntimeIsConnected(serverId);
  const visible = usePanelVisible();
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const hasSlack = useHostFeature(serverId, "slackAgent");
  const hasChatApps = useHostFeature(serverId, "channelAgents");
  const hasA2a = useHostFeature(serverId, "a2aChannel");
  const hasTools = useHostFeature(serverId, "mcpServers") && canManage;
  const ready = Boolean(visible && client && online);

  const managers = usePasswordManagerStatus(serverId, REFRESH_MS);
  const logins = useSiteLogins(serverId);
  const slack = useHostRead({
    source: "slack",
    serverId,
    enabled: ready && hasSlack,
    queryFn: async () => (await client!.listSlackAgentConnections()).connections,
  });
  const chatApps = useHostRead({
    source: "chat-apps",
    serverId,
    enabled: ready && hasChatApps,
    queryFn: async () => (await client!.listChannelAgentConnections()).connections,
  });
  const a2a = useHostRead({
    source: "a2a",
    serverId,
    enabled: ready && hasA2a,
    queryFn: async () => {
      const status = await client!.getA2AStatus();
      return { enabled: status.enabled, peers: status.peers };
    },
  });
  const tools = useHostRead({
    source: "tools",
    serverId,
    enabled: ready && hasTools,
    queryFn: async () => {
      const response = await client!.listMcpRegistry();
      return { servers: response.servers, oauth: response.oauth ?? {} };
    },
  });

  const items = useMemo(
    () =>
      connectedItems(
        {
          passwordManagers: managers.query.data,
          signIns: logins.query.data,
          slack: slack.data,
          chatApps: chatApps.data,
          a2a: a2a.data,
          tools: tools.data,
        },
        channelPlatformName,
      ),
    [managers.query.data, logins.query.data, slack.data, chatApps.data, a2a.data, tools.data],
  );

  const sources: [boolean, Read][] = [
    [managers.supported, managers.query],
    [logins.supported, logins.query],
    [hasSlack, slack],
    [hasChatApps, chatApps],
    [hasA2a, a2a],
    [hasTools, tools],
  ];
  const offered = sources.filter(([supported]) => supported).map(([, read]) => read);
  const unchecked = !online || offered.some((read) => read.isError);
  const checking = online && offered.some((read) => !read.isError && read.data === undefined);

  const refetchers = offered.map((read) => read.refetch);
  const refresh = useCallback(() => {
    if (!online) return;
    for (const refetch of refetchers) void refetch();
  }, [online, refetchers]);

  return { items, checking, unchecked, refresh };
}
