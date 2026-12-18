import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { MessageReaction } from "@getpaseo/protocol/message-reactions";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { useFetchQuery } from "@/data/query";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { withPersonReaction } from "./model";

export interface ChatReactions {
  reactions: readonly MessageReaction[];
  /** Null where the person may only look: a read-only conversation. */
  react: ((messageId: string, emoji: string | null) => void) | null;
}

const ChatReactionsContext = createContext<ChatReactions | null>(null);

/** Null when the host has no reactions, so nothing is offered or drawn. */
export function useChatReactions(): ChatReactions | null {
  return useContext(ChatReactionsContext);
}

export function ChatReactionsProvider({
  serverId,
  agentId,
  readOnly,
  children,
}: {
  serverId: string;
  agentId: string;
  readOnly: boolean;
  children: ReactNode;
}) {
  const client = useHostRuntimeClient(serverId);
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.messageReactions === true,
  );
  if (!client || !supported) {
    return <ChatReactionsContext.Provider value={null}>{children}</ChatReactionsContext.Provider>;
  }
  // Not keyed by chat: a draft's timeline becomes its agent's in the same mounted view, and a key
  // here would rebuild the whole list. Everything below already reads by host and chat.
  return (
    <HostReactions client={client} serverId={serverId} agentId={agentId} readOnly={readOnly}>
      {children}
    </HostReactions>
  );
}

function HostReactions({
  client,
  serverId,
  agentId,
  readOnly,
  children,
}: {
  client: DaemonClient;
  serverId: string;
  agentId: string;
  readOnly: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  const connected = useHostRuntimeIsConnected(serverId);
  const visible = useRetainedPanelActive();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["message-reactions", serverId, agentId], [serverId, agentId]);
  // Asking again after a reconnect or on return also renews the host's change notices.
  const query = useFetchQuery({
    queryKey,
    dataShape: "value",
    queryFn: async () => {
      const response = await client.getMessageReactions(agentId);
      if (response.error) throw new Error(response.error);
      return response.reactions;
    },
    enabled: connected && visible,
    staleTimeMs: 0,
    gcTime: 0,
    retry: false,
  });
  useEffect(
    () =>
      client.on("agent.reactions.changed", (message) => {
        if (message.payload.agentId === agentId) {
          queryClient.setQueryData(queryKey, message.payload.reactions);
        }
      }),
    [client, agentId, queryClient, queryKey],
  );
  const react = useCallback(
    async (messageId: string, emoji: string | null) => {
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData<MessageReaction[]>(queryKey) ?? [];
      queryClient.setQueryData(
        queryKey,
        withPersonReaction(before, messageId, emoji, new Date().toISOString()),
      );
      try {
        const response = await client.setMessageReaction(agentId, messageId, emoji);
        if (response.error) throw new Error(response.error);
        queryClient.setQueryData(queryKey, response.reactions);
      } catch {
        queryClient.setQueryData(queryKey, before);
        toast?.error(t("reactions.failed"));
      }
    },
    [client, agentId, queryClient, queryKey, toast, t],
  );
  const value = useMemo<ChatReactions>(
    () => ({
      reactions: query.data ?? [],
      react: readOnly ? null : (messageId, emoji) => void react(messageId, emoji),
    }),
    [query.data, readOnly, react],
  );
  return <ChatReactionsContext.Provider value={value}>{children}</ChatReactionsContext.Provider>;
}
