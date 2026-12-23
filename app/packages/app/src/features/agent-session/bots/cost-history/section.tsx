import { useEffect, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { useAppSettings } from "@/hooks/use-settings";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import {
  buildBotCostHistoryView,
  COST_HISTORY_DAYS,
  formatCostUsd,
  localDateKey,
  weekStart,
  type BotCostHistoryView,
  type BotCostPeriodState,
} from "./model";
import { estimatedCost } from "./tokens-model";
import { useBotUsage } from "./tokens-view";

const REFRESH_MS = 60_000;
const BAR_HEIGHT = 40;

function useLocalToday(): string {
  const [today, setToday] = useState(() => localDateKey());
  useEffect(() => {
    const timer = setInterval(() => setToday(localDateKey()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}

function periodLabel(
  t: TFunction,
  state: BotCostPeriodState,
  kind: "thisWeek" | "lastWeek",
): string {
  if (state.state === "reported") {
    return kind === "thisWeek"
      ? t("botCostHistory.thisWeekOnly", { amount: formatCostUsd(state.costUsd) })
      : t("botCostHistory.lastWeekValue", { amount: formatCostUsd(state.costUsd) });
  }
  if (kind === "thisWeek") {
    return state.state === "not_reported"
      ? t("botCostHistory.thisWeekNotReported")
      : t("botCostHistory.thisWeekNoRuns");
  }
  return state.state === "not_reported"
    ? t("botCostHistory.lastWeekNotReported")
    : t("botCostHistory.lastWeekNoRuns");
}

function headline(t: TFunction, view: BotCostHistoryView): string {
  if (view.thisWeek.state !== "reported") {
    return periodLabel(t, view.thisWeek, "thisWeek");
  }
  if (view.lastWeek.state !== "reported" || !view.comparison) {
    return periodLabel(t, view.thisWeek, "thisWeek");
  }
  const values = {
    amount: formatCostUsd(view.thisWeek.costUsd),
    previous: formatCostUsd(view.lastWeek.costUsd),
  };
  if (view.comparison === "up") return t("botCostHistory.thisWeekUp", values);
  if (view.comparison === "down") return t("botCostHistory.thisWeekDown", values);
  return t("botCostHistory.thisWeekSame", values);
}

function CostChart({
  view,
  estimate,
  t,
}: {
  view: BotCostHistoryView;
  /** From tokens, used when the provider reported no cost this week. */
  estimate: number | null;
  t: TFunction;
}) {
  const showLastWeek = !(view.thisWeek.state === "reported" && view.lastWeek.state === "reported");
  return (
    <>
      <Text style={styles.summary} testID="bot-cost-summary">
        {view.thisWeek.state === "not_reported" && estimate !== null
          ? t("botCostHistory.thisWeekEstimate", { amount: formatCostUsd(estimate) })
          : headline(t, view)}
      </Text>
      {showLastWeek ? (
        <Text style={styles.muted} testID="bot-cost-last-week">
          {periodLabel(t, view.lastWeek, "lastWeek")}
        </Text>
      ) : null}
      <View
        accessible
        accessibilityLabel={t("botCostHistory.dailyChart")}
        style={styles.chart}
        testID="bot-cost-bars"
      >
        {view.bars.map((bar) => {
          const unreported = bar.state === "not_reported";
          let height = 0;
          if (bar.state === "reported" && bar.ratio > 0) {
            height = Math.max(2, bar.ratio * BAR_HEIGHT);
          } else if (unreported) {
            height = 2;
          }
          return (
            <View key={bar.date} style={styles.barTrack}>
              <View
                testID={`bot-cost-bar-${bar.date}`}
                style={[styles.bar, unreported ? styles.barUnreported : null, { height }]}
              />
            </View>
          );
        })}
      </View>
      <Text style={styles.caption}>{t("botCostHistory.dailyCaption")}</Text>
    </>
  );
}

/**
 * A Bot's cost this week, last week and over 30 days, from provider-reported reply costs on the
 * computer that runs it. Nothing is shown until the Owner turns it on and the host offers it.
 */
export function BotCostSection({ botId, serverId }: { botId: string; serverId: string | null }) {
  const enabled = useAppSettings().settings.botCostHistory;
  const supported = useHostFeature(serverId, "botCostHistory");
  if (!enabled || !serverId || !supported) return null;
  return <BotCostHistory botId={botId} serverId={serverId} />;
}

function BotCostHistory({ botId, serverId }: { botId: string; serverId: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const today = useLocalToday();
  const query = useFetchQuery({
    dataShape: "value",
    staleTimeMs: REFRESH_MS,
    queryKey: ["bot-cost-history", serverId, botId, today],
    queryFn: () =>
      client!.botCostHistory({
        action: "get",
        botId,
        days: COST_HISTORY_DAYS,
        today,
      }),
    enabled: Boolean(client),
    refetchInterval: REFRESH_MS,
  });
  const view = query.data ? buildBotCostHistoryView(query.data.days, today) : null;
  const unavailable = !client || query.isError;
  const usage = useBotUsage(view?.thisWeek.state === "not_reported" ? serverId : null);
  const estimate = usage.rows
    ? estimatedCost(
        usage.rows.filter((row) => row.botId === botId),
        weekStart(today),
        today,
      )
    : null;
  return (
    <SettingsSection title={t("botCostHistory.section")} testID="bot-settings-cost">
      <SettingsCard>
        <View style={styles.body}>
          {unavailable ? (
            <>
              <Text style={styles.muted} testID="bot-cost-unavailable">
                {t("botCostHistory.unavailable")}
              </Text>
              {client ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => void query.refetch()}
                  testID="bot-cost-retry"
                >
                  {t("botCostHistory.retry")}
                </Button>
              ) : null}
            </>
          ) : view ? (
            <CostChart view={view} estimate={estimate} t={t} />
          ) : (
            <Text style={styles.muted} testID="bot-cost-loading">
              {t("botCostHistory.loading")}
            </Text>
          )}
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[2], padding: theme.spacing[4] },
  summary: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  caption: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
    height: BAR_HEIGHT,
    marginTop: theme.spacing[1],
  },
  barTrack: { flex: 1, height: BAR_HEIGHT, justifyContent: "flex-end" },
  bar: {
    width: "100%",
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.foregroundMuted,
  },
  barUnreported: { backgroundColor: theme.colors.foregroundExtraMuted },
}));
