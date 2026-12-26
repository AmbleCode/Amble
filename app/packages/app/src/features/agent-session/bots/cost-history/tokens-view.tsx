import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { isWeb } from "@/constants/platform";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { formatUsageHistoryTokens } from "@/usage/usage-history-model";
import { dotsRepository } from "../device-store";
import { downloadCsv } from "../run-audit/download-csv";
import { COST_HISTORY_DAYS, formatCostUsd, localDateKey, addDays } from "./model";
import {
  botUsageCsv,
  botUsageRows,
  groupUsage,
  type BotModelUsage,
  type TokenTotals,
} from "./tokens-model";

const REFRESH_MS = 5 * 60_000;
const readData = () => dotsRepository.getSnapshot().data;

/** This computer's Bot rows for the last 30 days, or null until they are known. */
export function useBotUsage(serverId: string | null): {
  rows: BotModelUsage[] | null;
  supported: boolean;
  failed: boolean;
  retry(): void;
} {
  const client = useHostRuntimeClient(serverId ?? "");
  // An older host reports no agent, which would read as no use at all.
  const supported = useHostFeature(serverId, "usageHistoryAgents") === true;
  const data = useSyncExternalStore(dotsRepository.subscribe, readData, readData);
  const today = localDateKey();
  const query = useFetchQuery({
    dataShape: "value",
    staleTimeMs: REFRESH_MS,
    queryKey: ["bot-token-usage", serverId, today],
    queryFn: () => {
      const since = new Date(`${addDays(today, -(COST_HISTORY_DAYS - 1))}T00:00:00`);
      return client!.getUsageHistory({
        since: since.toISOString(),
        until: new Date().toISOString(),
        resolution: "day",
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
    },
    enabled: Boolean(client && serverId && supported),
  });
  const rows = useMemo(
    () => (query.data && serverId ? botUsageRows(query.data, data, serverId) : null),
    [query.data, data, serverId],
  );
  const { refetch } = query;
  const retry = useCallback(() => void refetch(), [refetch]);
  return { rows, supported, failed: query.isError, retry };
}

function UsageRow({ label, totals }: { label: string; totals: TokenTotals }) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.muted}>
        {t("botCostHistory.tokensTotals", {
          input: formatUsageHistoryTokens(totals.input),
          output: formatUsageHistoryTokens(totals.output),
        })}
        {totals.requests > totals.unpriced
          ? ` · ${t("botCostHistory.tokensCost", { amount: formatCostUsd(totals.costUsd) })}`
          : ""}
      </Text>
      <Text style={styles.muted}>
        {t("botCostHistory.tokensCache", {
          read: formatUsageHistoryTokens(totals.cacheRead),
          write: formatUsageHistoryTokens(totals.cacheWrite),
        })}
      </Text>
    </View>
  );
}

/** A Bot's tokens by model, every Bot's total, and the same days as a CSV file (web). */
export function BotTokensSection({ botId, serverId }: { botId: string; serverId: string | null }) {
  const { t } = useTranslation();
  const usage = useBotUsage(serverId);
  const { rows } = usage;
  const mine = useMemo(
    () =>
      groupUsage(
        (rows ?? []).filter((row) => row.botId === botId),
        (row) => row.model,
      ),
    [rows, botId],
  );
  const bots = useMemo(() => groupUsage(rows ?? [], (row) => row.bot), [rows]);
  const exportCsv = useCallback(
    () => downloadCsv(botUsageCsv(rows ?? []), "amble-bot-usage.csv"),
    [rows],
  );
  if (!serverId || !usage.supported) return null;
  return (
    <SettingsSection title={t("botCostHistory.tokensSection")} testID="bot-settings-tokens">
      <SettingsCard>
        <View style={styles.body}>
          {usage.failed ? (
            <>
              <Text style={styles.muted}>{t("botCostHistory.tokensUnavailable")}</Text>
              <Button variant="ghost" size="sm" onPress={usage.retry}>
                {t("botCostHistory.retry")}
              </Button>
            </>
          ) : null}
          {!usage.failed && !rows ? (
            <Text style={styles.muted}>{t("botCostHistory.loading")}</Text>
          ) : null}
          {rows && mine.length === 0 ? (
            <Text style={styles.muted}>{t("botCostHistory.tokensNone")}</Text>
          ) : null}
          {mine.map((group) => (
            <UsageRow key={group.key} label={group.key} totals={group} />
          ))}
          {bots.length > 1 ? (
            <>
              <Text style={styles.heading}>{t("botCostHistory.tokensAllBots")}</Text>
              {bots.map((group) => (
                <UsageRow key={group.key} label={group.key} totals={group} />
              ))}
            </>
          ) : null}
          {rows && rows.length > 0 && isWeb ? (
            <Button variant="outline" size="sm" style={styles.start} onPress={exportCsv}>
              {t("botCostHistory.tokensExport")}
            </Button>
          ) : null}
          <Text style={styles.muted}>{t("botCostHistory.tokensNote")}</Text>
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[2], padding: theme.spacing[4] },
  row: { gap: theme.spacing[1] },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    marginTop: theme.spacing[2],
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  start: { alignSelf: "flex-start" },
}));
