/*
 * The row is adapted from stv1024/token-ledger (MIT), Copyright (c) 2026 TokenLedger contributors.
 * Modified by Amble Contributors; see the server feature's THIRD_PARTY_NOTICES.md.
 */
import type { Reply, ReplyCostsSummary } from "@getpaseo/protocol/reply-costs";
import { useFetchQuery } from "@/data/query";
import { PressHighlight } from "@/components/ui/press-highlight";
import Coins from "lucide-react-native/icons/coins";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useSidebarToolsHost } from "@/components/sidebar/sidebar-host";
import { useAppSettings } from "@/hooks/use-settings";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { ICON_SIZE, type Theme } from "@/styles/theme";

const REFRESH_MS = 10_000;
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedCoins = withUnistyles(Coins);

function startOfToday(now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
}

function startOfMonth(now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

/** Rolls over at local midnight. A minute poll also survives sleep and DST changes. */
function useStartOfToday(): string {
  const [start, setStart] = useState(startOfToday);
  useEffect(() => {
    const timer = setInterval(() => setStart(startOfToday()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return start;
}

function useStartOfMonth(): string {
  const [start, setStart] = useState(startOfMonth);
  useEffect(() => {
    const timer = setInterval(() => setStart(startOfMonth()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return start;
}

function formatTotal(usd: number): string {
  return usd < 1 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`;
}

function rowStyle({ hovered }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.row, hovered && styles.rowHovered];
}

function RecentReply({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const details = [reply.model ?? reply.provider, reply.tokens].filter(Boolean).join(" · ");
  return (
    <View style={styles.reply}>
      <View style={styles.replyHeader}>
        <Text numberOfLines={1} style={styles.replyTitle}>
          {reply.title || t("builtInTools.replyCosts.untitled")}
        </Text>
        {reply.cost ? <Text style={styles.replyCost}>{reply.cost}</Text> : null}
      </View>
      <Text numberOfLines={1} style={styles.muted}>
        {details}
      </Text>
    </View>
  );
}

function Details({
  summary,
  month,
  limitUsd,
}: {
  summary: ReplyCostsSummary;
  month?: ReplyCostsSummary;
  limitUsd?: number | null;
}) {
  const { t } = useTranslation();
  const partial = summary.priced > 0 && summary.priced < summary.replies;
  const monthSpent = month?.costUsd ?? 0;
  const overLimit = typeof limitUsd === "number" && monthSpent >= limitUsd;
  return (
    <View style={styles.details} testID="sidebar-reply-costs-details">
      {month && (month.replies > 0 || typeof limitUsd === "number") ? (
        <Text
          style={[styles.muted, overLimit ? styles.warning : null]}
          testID="sidebar-reply-costs-month"
        >
          {typeof limitUsd === "number"
            ? t("builtInTools.replyCosts.monthWithLimit", {
                defaultValue: "This month: {{spent}} of {{limit}} limit",
                spent: formatTotal(monthSpent),
                limit: formatTotal(limitUsd),
              })
            : t("builtInTools.replyCosts.month", {
                defaultValue: "This month: {{spent}}",
                spent: formatTotal(monthSpent),
              })}
        </Text>
      ) : null}
      {partial ? (
        <Text style={styles.muted}>
          {t("builtInTools.replyCosts.partial", { priced: summary.priced, total: summary.replies })}
        </Text>
      ) : null}
      {summary.recent.slice(0, 8).map((reply) => (
        <RecentReply key={`${reply.agentId}:${reply.at}`} reply={reply} />
      ))}
    </View>
  );
}

function Row({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const { config } = useDaemonConfig(serverId);
  const limitUsd =
    typeof config?.monthlyApiLimitUsd === "number" ? config.monthlyApiLimitUsd : null;
  const since = useStartOfToday();
  const monthStart = useStartOfMonth();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const { data } = useFetchQuery({
    dataShape: "value",
    staleTimeMs: REFRESH_MS,
    queryKey: ["reply-costs", serverId, since],
    queryFn: () => client!.getReplyCosts(since),
    enabled: client !== null,
    refetchInterval: REFRESH_MS,
  });
  const { data: month } = useFetchQuery({
    dataShape: "value",
    staleTimeMs: REFRESH_MS,
    queryKey: ["reply-costs-month", serverId, monthStart],
    queryFn: () => client!.getReplyCosts(monthStart),
    enabled: client !== null,
    refetchInterval: REFRESH_MS,
  });
  if (!data || data.replies === 0) return null;
  const value =
    data.costUsd === null
      ? t("builtInTools.replyCosts.replies", { total: data.replies })
      : formatTotal(data.costUsd);
  return (
    <View>
      <PressHighlight
        accessibilityRole="button"
        aria-expanded={open}
        onPress={toggle}
        style={rowStyle}
        testID="sidebar-reply-costs"
      >
        <ThemedCoins size={ICON_SIZE.sm} uniProps={mutedIcon} />
        <Text numberOfLines={1} style={styles.label}>
          {t("builtInTools.replyCosts.today")}
        </Text>
        <Text numberOfLines={1} style={styles.value}>
          {value}
        </Text>
      </PressHighlight>
      {open ? <Details summary={data} month={month} limitUsd={limitUsd} /> : null}
    </View>
  );
}

/** What today's replies cost. Nothing while switched off or before the first reply. */
export function ReplyCostsSidebarRow() {
  const enabled = useAppSettings().settings.sidebarReplyCosts;
  const { serverId, available } = useSidebarToolsHost();
  return enabled && available ? <Row serverId={serverId} /> : null;
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 32,
    marginHorizontal: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  rowHovered: { backgroundColor: theme.colors.surface2 },
  label: { flex: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  value: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  details: {
    gap: theme.spacing[2],
    marginHorizontal: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingBottom: theme.spacing[2],
  },
  reply: { gap: 2 },
  replyHeader: { flexDirection: "row", gap: theme.spacing[2] },
  replyTitle: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  replyCost: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  warning: { color: theme.colors.destructive },
}));
