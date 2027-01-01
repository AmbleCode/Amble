// Adapted from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy); see THIRD_PARTY_NOTICES.md.
// The Amble Usage history tab reads the daemon's local transcript summary through the core RPC.
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { mutedIconColorMapping } from "@/components/ui/icon-button-chrome";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import {
  formatUsageHistoryError,
  formatUsageHistoryTokens,
  formatUsageHistoryUsd,
  summarizeUsageHistory,
  usageHistoryChangePct,
  usageHistoryPreviousWindow,
  usageHistoryRangeWindow,
  usageHistorySeries,
  USAGE_HISTORY_RANGES,
  type UsageHistoryProviderSummary,
  type UsageHistoryRange,
  type UsageHistoryTotals,
  type UsageHistoryWindow,
} from "./usage-history-model";
import {
  HistoryBreakdown,
  HistoryCostTypes,
  HistoryTrend,
  type HistoryBreakdownView,
} from "./usage-history-charts";
import type { UsageHistorySummary } from "@getpaseo/protocol/usage-history";

const STALE_TIME_MS = 60_000;
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);

function historyQueryKey(serverId: string, range: UsageHistoryRange) {
  return ["usage-history", serverId, range] as const;
}

/** The comparison and time-of-day reads, under one prefix so Refresh can drop both. */
function historyExtraQueryKey(serverId: string, range: UsageHistoryRange) {
  return ["usage-history-extra", serverId, range] as const;
}

function HistoryToolbar({
  range,
  refreshing,
  onRangeChange,
  onRefresh,
}: {
  readonly range: UsageHistoryRange;
  readonly refreshing: boolean;
  readonly onRangeChange: (range: UsageHistoryRange) => void;
  readonly onRefresh: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.toolbar}>
      <SegmentedControl
        options={USAGE_HISTORY_RANGES.map((option) => ({
          value: option.value,
          label: t(`providerUsage.history.range.${option.value}`, {
            defaultValue: option.label,
          }),
          testID: `usage-history-range-${option.value}`,
        }))}
        value={range}
        onValueChange={onRangeChange}
        size="sm"
        variant="grouped"
        wrap
        style={styles.rangeControl}
        testID="usage-history-range"
      />
      <Button
        variant="outline"
        size="sm"
        disabled={refreshing}
        loading={refreshing}
        onPress={onRefresh}
        accessibilityLabel={t("providerUsage.history.refresh", {
          defaultValue: "Refresh usage history",
        })}
        testID="usage-history-refresh"
      >
        {t("providerUsage.history.refreshShort", { defaultValue: "Refresh" })}
      </Button>
    </View>
  );
}

function Stat({
  label,
  value,
  note,
  testID,
}: {
  readonly label: string;
  readonly value: string;
  /** Reserved while loading so the cards do not jump. */
  readonly note?: string;
  readonly testID: string;
}) {
  return (
    <View style={[settingsStyles.card, styles.stat]} testID={testID}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
      {note !== undefined ? (
        <Text style={styles.muted} testID={`${testID}-change`}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

function formatChange(
  current: number,
  previous: number | undefined,
  range: UsageHistoryRange,
  t: TFunction,
): string | undefined {
  if (range === "all") return undefined;
  if (previous === undefined) return " ";
  const percent = usageHistoryChangePct(current, previous);
  if (percent === null) {
    return t("providerUsage.history.noPrevious", { defaultValue: "No earlier usage to compare" });
  }
  const change = `${percent > 0 ? "+" : ""}${percent}%`;
  switch (range) {
    case "today":
      return t("providerUsage.history.changeToday", {
        defaultValue: "{{change}} vs yesterday by now",
        change,
      });
    case "7d":
      return t("providerUsage.history.changeWeek", {
        defaultValue: "{{change}} vs previous 7 days",
        change,
      });
    case "30d":
      return t("providerUsage.history.changeMonth", {
        defaultValue: "{{change}} vs previous 30 days",
        change,
      });
  }
}

function HistoryStats({
  totals,
  previous,
  range,
}: {
  readonly totals: UsageHistoryTotals;
  readonly previous: UsageHistoryTotals | null;
  readonly range: UsageHistoryRange;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.stats}>
      <Stat
        label={t("providerUsage.history.cost", { defaultValue: "Estimated cost" })}
        value={formatUsageHistoryUsd(totals.costUsd)}
        note={formatChange(totals.costUsd, previous?.costUsd, range, t)}
        testID="usage-history-cost"
      />
      <Stat
        label={t("providerUsage.history.tokens", { defaultValue: "Tokens" })}
        value={formatUsageHistoryTokens(totals.tokens)}
        note={formatChange(totals.tokens, previous?.tokens, range, t)}
        testID="usage-history-tokens"
      />
      <Stat
        label={t("providerUsage.history.savings", { defaultValue: "Cache savings" })}
        value={formatUsageHistoryUsd(totals.cacheSavingsUsd)}
        note={formatChange(totals.cacheSavingsUsd, previous?.cacheSavingsUsd, range, t)}
        testID="usage-history-savings"
      />
    </View>
  );
}

function HistoryProviders({
  providers,
}: {
  readonly providers: readonly UsageHistoryProviderSummary[];
}) {
  return (
    <View style={styles.providerRow} testID="usage-history-providers">
      {providers.map((provider) => (
        <View key={provider.provider} style={styles.providerChip}>
          <Text style={styles.providerName}>{provider.label}</Text>
          <Text style={styles.muted}>
            {formatUsageHistoryUsd(provider.costUsd)} · {formatUsageHistoryTokens(provider.tokens)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function HistoryNote({
  pricingUnavailable,
  unpricedRecords,
}: {
  readonly pricingUnavailable: boolean;
  readonly unpricedRecords: number;
}) {
  const { t } = useTranslation();
  return (
    <Text style={styles.footNote} testID="usage-history-note">
      {t("providerUsage.history.note", {
        defaultValue:
          "Read from local session files on this host. Costs are estimates from known model prices; they are not a bill.",
      })}
      {pricingUnavailable
        ? ` ${t("providerUsage.history.pricingUnavailable", {
            defaultValue: "Model prices could not be loaded, so cost shows zero.",
          })}`
        : ""}
      {unpricedRecords > 0
        ? ` ${t("providerUsage.history.unpriced", {
            defaultValue: "{{count}} records used an unpriced model.",
            count: unpricedRecords,
          })}`
        : ""}
    </Text>
  );
}

function HistoryMessage({ text }: { readonly text: string }) {
  return (
    <View style={[settingsStyles.card, styles.emptyCard]}>
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

function HistoryEmpty() {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.card, styles.emptyCard]} testID="usage-history-empty">
      <Text style={styles.emptyTitle}>
        {t("providerUsage.history.emptyTitle", { defaultValue: "No usage found in this range" })}
      </Text>
      <Text style={styles.muted}>
        {t("providerUsage.history.emptyBody", {
          defaultValue:
            "Amble reads local session files from Claude Code, Codex, OpenCode, Pi, Grok, Muse, Antigravity and Cursor on this host. Run an agent, then refresh.",
        })}
      </Text>
    </View>
  );
}

function HistoryContent({
  serverId,
  range,
  window,
  summary,
  previous,
  view,
  onViewChange,
  showAll,
  onShowAll,
}: {
  readonly serverId: string;
  readonly range: UsageHistoryRange;
  readonly window: UsageHistoryWindow;
  readonly summary: UsageHistorySummary;
  readonly previous: UsageHistoryTotals | null;
  readonly view: HistoryBreakdownView;
  readonly onViewChange: (view: HistoryBreakdownView) => void;
  readonly showAll: boolean;
  readonly onShowAll: () => void;
}) {
  const client = useHostRuntimeClient(serverId);
  const totals = summarizeUsageHistory(summary);
  const series = usageHistorySeries(totals.bucketSummaries, range, window);
  // Hourly buckets are only read once someone asks for the time of day.
  const hours = useFetchQuery({
    dataShape: "value",
    staleTimeMs: STALE_TIME_MS,
    queryKey: [...historyExtraQueryKey(serverId, range), "hours"],
    queryFn: () => client!.getUsageHistory({ ...window, resolution: "hour" }),
    enabled: Boolean(client && view === "hours"),
  });
  const useCost = totals.costUsd > 0;
  return (
    <>
      <HistoryStats totals={totals} previous={previous} range={range} />
      {series.bars.length > 1 ? <HistoryTrend series={series} useCost={useCost} /> : null}
      <HistoryCostTypes summary={summary} />
      <HistoryBreakdown
        summary={summary}
        models={totals.modelSummaries}
        records={totals.records}
        hourly={hours.data}
        hourlyError={hours.error ? formatUsageHistoryError(hours.error) : null}
        useCost={useCost}
        view={view}
        onViewChange={onViewChange}
        showAll={showAll}
        onShowAll={onShowAll}
      />
      <HistoryProviders providers={totals.providerSummaries} />
      <HistoryNote
        pricingUnavailable={totals.pricingUnavailable}
        unpricedRecords={totals.unpricedRecords}
      />
    </>
  );
}

export function UsageHistoryPanel({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "usageHistory");
  const [range, setRange] = useState<UsageHistoryRange>("7d");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [view, setView] = useState<HistoryBreakdownView>("models");
  const [showAll, setShowAll] = useState(false);
  const requestRef = useRef(0);
  const queryClient = useQueryClient();

  const window = useMemo(() => usageHistoryRangeWindow(range), [range]);
  const queryKey = historyQueryKey(serverId, range);
  const enabled = Boolean(client && connected && supported);
  const query = useFetchQuery({
    dataShape: "value",
    staleTimeMs: STALE_TIME_MS,
    queryKey,
    queryFn: () =>
      client!.getUsageHistory({
        since: window.since,
        until: window.until,
        resolution: window.resolution,
        timeZone: window.timeZone,
      }),
    enabled,
  });

  const previousWindow = useMemo(() => usageHistoryPreviousWindow(range, window), [range, window]);
  const previousQuery = useFetchQuery({
    dataShape: "value",
    staleTimeMs: STALE_TIME_MS,
    queryKey: [...historyExtraQueryKey(serverId, range), "previous"],
    queryFn: () => client!.getUsageHistory(previousWindow!),
    enabled: enabled && previousWindow !== null,
  });

  const refresh = useCallback(() => {
    if (!client || refreshing) return;
    const request = requestRef.current + 1;
    requestRef.current = request;
    setRefreshing(true);
    setRefreshError(null);
    void client
      .getUsageHistory({
        since: window.since,
        until: window.until,
        resolution: window.resolution,
        timeZone: window.timeZone,
        refresh: true,
      })
      .then(
        (summary) => {
          if (requestRef.current !== request) return;
          queryClient.setQueryData(queryKey, summary);
          void queryClient.invalidateQueries({ queryKey: historyExtraQueryKey(serverId, range) });
          setRefreshing(false);
          return summary;
        },
        (error: unknown) => {
          if (requestRef.current !== request) return;
          setRefreshError(formatUsageHistoryError(error));
          setRefreshing(false);
          return undefined;
        },
      );
  }, [client, queryClient, queryKey, range, refreshing, serverId, window]);

  if (!supported) {
    return (
      <HistoryMessage
        text={t("providerUsage.history.hostUpgradeRequired", {
          defaultValue: "Update this host to see usage history.",
        })}
      />
    );
  }
  if (!connected || !client) {
    return (
      <HistoryMessage
        text={t("providerUsage.history.offline", {
          defaultValue: "Connect to this host to see usage history.",
        })}
      />
    );
  }
  if (query.error && !query.data) {
    return (
      <View style={[settingsStyles.card, styles.errorCard]} testID="usage-history-error">
        <Text style={styles.errorText}>{formatUsageHistoryError(query.error)}</Text>
        <Button variant="outline" size="sm" onPress={refresh}>
          {t("providerUsage.retry")}
        </Button>
      </View>
    );
  }
  if (!query.data) {
    return (
      <View style={styles.loading} testID="usage-history-loading">
        <ThemedLoadingSpinner size="small" uniProps={mutedIconColorMapping} />
        <Text style={styles.muted}>
          {t("providerUsage.history.loading", { defaultValue: "Reading local transcripts…" })}
        </Text>
      </View>
    );
  }

  const summary = query.data;
  const previous = previousQuery.data ? summarizeUsageHistory(previousQuery.data) : null;
  return (
    <View style={styles.root} testID="usage-history">
      <HistoryToolbar
        range={range}
        refreshing={refreshing}
        onRangeChange={(value) => {
          setShowAll(false);
          setRange(value);
          setRefreshError(null);
        }}
        onRefresh={refresh}
      />
      {refreshError ? (
        <Text style={styles.errorText} testID="usage-history-refresh-error">
          {refreshError}
        </Text>
      ) : null}
      {query.error ? (
        <Text style={styles.errorText} testID="usage-history-stale-error">
          {formatUsageHistoryError(query.error)}
        </Text>
      ) : null}
      {summary.buckets.length === 0 ? (
        <HistoryEmpty />
      ) : (
        <HistoryContent
          serverId={serverId}
          range={range}
          window={window}
          summary={summary}
          previous={previous}
          view={view}
          onViewChange={(value) => {
            setShowAll(false);
            setView(value);
          }}
          showAll={showAll}
          onShowAll={() => setShowAll(true)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    gap: theme.spacing[3],
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  rangeControl: {
    flex: 1,
  },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  stat: {
    flexGrow: 1,
    flexBasis: 140,
    padding: theme.spacing[3],
    gap: theme.spacing[1],
  },
  statValue: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.medium,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  providerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  providerChip: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.base,
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 2,
  },
  providerName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  footNote: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  emptyCard: {
    padding: theme.spacing[4],
    gap: theme.spacing[2],
  },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  errorCard: {
    padding: theme.spacing[4],
    gap: theme.spacing[3],
    alignItems: "flex-start",
  },
  errorText: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  loading: {
    paddingVertical: theme.spacing[8],
    alignItems: "center",
    gap: theme.spacing[2],
  },
}));
