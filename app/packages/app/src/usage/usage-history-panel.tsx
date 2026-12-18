// Adapted from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy); see THIRD_PARTY_NOTICES.md.
// The Amble Usage history tab reads the daemon's local transcript summary through the core RPC.
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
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
  usageHistoryBucketLabel,
  usageHistoryRangeWindow,
  USAGE_HISTORY_RANGES,
  type UsageHistoryBucketSummary,
  type UsageHistoryModelSummary,
  type UsageHistoryProviderSummary,
  type UsageHistoryRange,
  type UsageHistoryTotals,
} from "./usage-history-model";

const STALE_TIME_MS = 60_000;
const RECENT_BUCKETS = 30;
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);

function historyQueryKey(serverId: string, range: UsageHistoryRange) {
  return ["usage-history", serverId, range] as const;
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
  testID,
}: {
  readonly label: string;
  readonly value: string;
  readonly testID: string;
}) {
  return (
    <View style={[settingsStyles.card, styles.stat]} testID={testID}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function HistoryStats({ totals }: { readonly totals: UsageHistoryTotals }) {
  const { t } = useTranslation();
  return (
    <View style={styles.stats}>
      <Stat
        label={t("providerUsage.history.cost", { defaultValue: "Estimated cost" })}
        value={formatUsageHistoryUsd(totals.costUsd)}
        testID="usage-history-cost"
      />
      <Stat
        label={t("providerUsage.history.tokens", { defaultValue: "Tokens" })}
        value={formatUsageHistoryTokens(totals.tokens)}
        testID="usage-history-tokens"
      />
      <Stat
        label={t("providerUsage.history.savings", { defaultValue: "Cache savings" })}
        value={formatUsageHistoryUsd(totals.cacheSavingsUsd)}
        testID="usage-history-savings"
      />
    </View>
  );
}

function HistoryChart({
  buckets,
  resolution,
  chartPeak,
  useCost,
}: {
  readonly buckets: readonly UsageHistoryBucketSummary[];
  readonly resolution: "day" | "hour";
  readonly chartPeak: number;
  readonly useCost: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.card, styles.section]} testID="usage-history-chart">
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {useCost
            ? t("providerUsage.history.costOverTime", { defaultValue: "Cost over time" })
            : t("providerUsage.history.tokensOverTime", { defaultValue: "Tokens over time" })}
        </Text>
        <Text style={styles.muted}>
          {t("providerUsage.history.estimateNote", { defaultValue: "Estimate" })}
        </Text>
      </View>
      <View style={styles.chartBars}>
        {buckets.map((bucket) => {
          const value = useCost ? bucket.costUsd : bucket.tokens;
          const height = chartPeak > 0 ? Math.max(3, Math.round((value / chartPeak) * 64)) : 3;
          return (
            <View key={bucket.bucket} style={styles.chartColumn}>
              <View style={[styles.chartBar, { height }]} />
              <Text style={styles.chartLabel} numberOfLines={1}>
                {usageHistoryBucketLabel(bucket.bucket, resolution)}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function HistoryModels({
  models,
  hiddenModels,
  records,
  onShowAll,
}: {
  readonly models: readonly UsageHistoryModelSummary[];
  readonly hiddenModels: number;
  readonly records: number;
  readonly onShowAll: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.card, styles.section]} testID="usage-history-models">
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {t("providerUsage.history.byModel", { defaultValue: "By model" })}
        </Text>
        <Text style={styles.muted}>
          {t("providerUsage.history.recordCount", {
            defaultValue: "{{count}} records",
            count: records,
          })}
        </Text>
      </View>
      {models.map((model) => (
        <View key={`${model.provider}:${model.model}`} style={styles.modelRow}>
          <View style={styles.modelText}>
            <Text style={styles.modelName} numberOfLines={1}>
              {model.model}
            </Text>
            <Text style={styles.muted} numberOfLines={1}>
              {model.providerLabel}
            </Text>
          </View>
          <View style={styles.modelNumbers}>
            <Text style={styles.modelCost}>{formatUsageHistoryUsd(model.costUsd)}</Text>
            <Text style={styles.muted}>
              {formatUsageHistoryTokens(model.tokens)}{" "}
              {t("providerUsage.history.tokensShort", { defaultValue: "tokens" })}
            </Text>
          </View>
        </View>
      ))}
      {hiddenModels > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={onShowAll}
          style={styles.showMore}
          testID="usage-history-show-more"
        >
          {t("providerUsage.history.showAllModels", {
            defaultValue: "Show {{count}} more models",
            count: hiddenModels,
          })}
        </Button>
      ) : null}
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
  summary,
  showAllModels,
  onShowAll,
}: {
  readonly summary: UsageHistoryTotals;
  readonly showAllModels: boolean;
  readonly onShowAll: () => void;
}) {
  const models = showAllModels ? summary.modelSummaries : summary.modelSummaries.slice(0, 8);
  const hiddenModels = summary.modelSummaries.length - models.length;
  const recentBuckets = summary.bucketSummaries.slice(-RECENT_BUCKETS);
  const peakCost = Math.max(...recentBuckets.map((bucket) => bucket.costUsd), 0);
  const peakTokens = Math.max(...recentBuckets.map((bucket) => bucket.tokens), 0);
  const useCostForChart = peakCost > 0;
  const chartPeak = useCostForChart ? peakCost : peakTokens;
  return (
    <>
      <HistoryStats totals={summary} />
      {recentBuckets.length > 1 ? (
        <HistoryChart
          buckets={recentBuckets}
          resolution={summary.resolution}
          chartPeak={chartPeak}
          useCost={useCostForChart}
        />
      ) : null}
      <HistoryModels
        models={models}
        hiddenModels={hiddenModels}
        records={summary.records}
        onShowAll={onShowAll}
      />
      <HistoryProviders providers={summary.providerSummaries} />
      <HistoryNote
        pricingUnavailable={summary.pricingUnavailable}
        unpricedRecords={summary.unpricedRecords}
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
  const [showAllModels, setShowAllModels] = useState(false);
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
  }, [client, queryClient, queryKey, refreshing, window]);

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
  const totals = summarizeUsageHistory(summary);
  return (
    <View style={styles.root} testID="usage-history">
      <HistoryToolbar
        range={range}
        refreshing={refreshing}
        onRangeChange={(value) => {
          setShowAllModels(false);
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
          summary={totals}
          showAllModels={showAllModels}
          onShowAll={() => setShowAllModels(true)}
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
  section: {
    padding: theme.spacing[3],
    gap: theme.spacing[3],
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  chartBars: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
    height: 94,
  },
  chartColumn: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[1],
  },
  chartBar: {
    width: "100%",
    maxWidth: 22,
    minHeight: 3,
    borderRadius: 2,
    backgroundColor: theme.colors.accent,
    opacity: 0.75,
  },
  chartLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: 10,
  },
  modelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  modelText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  modelName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  modelNumbers: {
    alignItems: "flex-end",
    gap: 2,
  },
  modelCost: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  showMore: {
    alignSelf: "flex-start",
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
