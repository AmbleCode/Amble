import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { BotLookRecord } from "@getpaseo/protocol/bot-proactivity";
import { SettingsCard, SettingsDetailRow, SettingsSection } from "@/components/settings";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { requestBotRecentLooks } from "../host-capabilities";
import { formatCostUsd } from "../cost-history/model";
import type { DotChat } from "../model";

const SHOWN = 8;

/** This Bot's proactive looks, newest first: when, what woke it, how it ended, what it used. */
export function BotRecentLooksSection({
  botId,
  serverId,
  chats,
}: {
  botId: string;
  serverId: string | null;
  chats: readonly DotChat[];
}) {
  const { t } = useTranslation();
  const supported = useHostFeature(serverId ?? "", "botRecentLooks") === true;
  const agentIds = useMemo(
    () =>
      chats
        .flatMap((chat) => (chat.dotId === botId && chat.agentId ? [chat.agentId] : []))
        .slice(-100),
    [botId, chats],
  );
  const enabled = supported && serverId !== null && agentIds.length > 0;
  const looks = useFetchQuery({
    queryKey: ["bot-recent-looks", serverId, agentIds],
    enabled,
    queryFn: () => requestBotRecentLooks(serverId!, agentIds),
    dataShape: "value",
    staleTimeMs: 30_000,
  });
  const rows = looks.data?.looks.slice(0, SHOWN);
  // Nothing to say until a look has happened.
  if (!enabled || !rows?.length) return null;
  return (
    <SettingsSection title={t("botsLooks.title")} testID="bot-settings-recent-looks">
      <SettingsCard>
        {rows.map((look) => (
          <LookRow key={look.id} look={look} />
        ))}
      </SettingsCard>
      <Text style={styles.note}>{t("botsLooks.note")}</Text>
    </SettingsSection>
  );
}

function LookRow({ look }: { look: BotLookRecord }) {
  const { t } = useTranslation();
  const woke = {
    morning: t("botsLooks.morning"),
    afternoon: t("botsLooks.afternoon"),
    evening: t("botsLooks.evening"),
    scheduled: t("botsLooks.scheduled"),
  }[look.when];
  const ended = {
    running: t("botsLooks.running"),
    raised: look.said ?? t("botsLooks.raised"),
    quiet: t("botsLooks.quiet"),
    failed: t("botsLooks.failed"),
  }[look.outcome];
  const hint = [
    ended,
    look.read.length ? t("botsLooks.used", { tools: look.read.join(", ") }) : null,
    look.costUsd === null ? null : formatCostUsd(look.costUsd),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <SettingsDetailRow label={`${new Date(look.at).toLocaleString()} · ${woke}`} hint={hint} />
  );
}

const styles = StyleSheet.create((theme) => ({
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[1],
    paddingTop: theme.spacing[2],
  },
}));
