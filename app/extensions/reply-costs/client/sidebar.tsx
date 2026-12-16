/*
 * The row is adapted from client/sidebar.tsx in stv1024/token-ledger (MIT), Copyright (c) 2026
 * TokenLedger contributors. Modified by Amble Contributors; see THIRD_PARTY_NOTICES.md.
 */
import {
  useRpc,
  type PluginPopoverProps,
  type PluginSidebarItemProps,
} from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Text, View } from "react-native";
import { ledgerRead, type Reply } from "../shared/ledger";
import { useStartOfToday } from "./day";
import { coverageLabel, todayLabel } from "./label";

function useLedger() {
  const read = useRpc(ledgerRead);
  const since = useStartOfToday();
  return useQuery({
    queryKey: ["reply-costs", since],
    queryFn: () => read({ since }),
    refetchInterval: 5000,
  });
}

function when(at: string): string {
  return new Date(at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function details(reply: Reply): string {
  return [
    when(reply.at),
    reply.model ?? reply.provider,
    reply.tokens,
    reply.cache ? `${reply.cache} cached` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function RepliesPopover({ theme, layout }: PluginPopoverProps) {
  const { data } = useLedger();
  const muted = { color: theme.colors.foregroundMuted, fontSize: 11 };
  const coverage = data ? coverageLabel(data) : null;
  return (
    <View
      style={{
        gap: 10,
        padding: layout.compact ? 16 : 12,
        minWidth: 260,
        maxWidth: 360,
        backgroundColor: theme.colors.surface1,
      }}
    >
      {!data ? <Text style={muted}>Loading...</Text> : null}
      {data ? (
        <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>
          Today: {todayLabel(data)}
        </Text>
      ) : null}
      {coverage ? <Text style={muted}>{coverage}</Text> : null}
      {data && data.recent.length === 0 ? <Text style={muted}>No replies yet.</Text> : null}
      {data?.recent.slice(0, 15).map((reply) => (
        <View key={`${reply.agentId}:${reply.at}`} style={{ gap: 2 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Text
              numberOfLines={1}
              style={{ flex: 1, color: theme.colors.foreground, fontSize: 12 }}
            >
              {reply.title || "Untitled chat"}
            </Text>
            {reply.cost ? (
              <Text
                style={{
                  color: theme.colors.foreground,
                  fontSize: 12,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {reply.cost}
              </Text>
            ) : null}
          </View>
          <Text style={muted}>{details(reply)}</Text>
        </View>
      ))}
    </View>
  );
}

export function RepliesSidebarItem({ theme, openPopover }: PluginSidebarItemProps) {
  const { data } = useLedger();
  const label = data && data.replies > 0 ? todayLabel(data) : null;
  const trailing = useMemo(
    () =>
      label === null ? null : (
        <Text
          accessibilityLabel={`Today ${label}`}
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: 12,
            fontVariant: ["tabular-nums"],
          }}
        >
          {label}
        </Text>
      ),
    [label, theme],
  );
  return (
    <SidebarRow icon="Coins" onPress={() => openPopover(RepliesPopover)} trailing={trailing} />
  );
}
