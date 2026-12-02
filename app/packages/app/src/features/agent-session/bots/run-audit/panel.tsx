import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { isWeb } from "@/constants/platform";
import type { SongRunAuditAnswer, SongRunAuditEntry } from "@getpaseo/protocol/song-run-audit";
import { settingsStyles } from "@/styles/settings";
import { formatTimeAgo } from "@/utils/time";
import { AskActivityLog } from "./ask";
import { answerApplies } from "./ask-model";
import { downloadCsv } from "./download-csv";
import { emptyStateKey, initiatorLabel, runAuditReference } from "./model";
import { useRunAudit, type RunAuditClient } from "./use-run-audit";

function RunAuditStatus({
  status,
  empty,
  filtered,
  onRetry,
}: {
  status: ReturnType<typeof useRunAudit>["status"];
  empty: boolean;
  filtered: boolean;
  onRetry(): void;
}) {
  const { t } = useTranslation();
  if (status === "loading")
    return (
      <Text style={styles.note} accessibilityRole="progressbar" testID="run-audit-loading">
        {t("Loading...")}
      </Text>
    );
  if (status === "denied")
    return (
      <Text style={styles.note} accessibilityRole="alert" testID="run-audit-denied">
        {t("Only the computer owner can read the activity log.")}
      </Text>
    );
  if (status === "unavailable")
    return (
      <View style={styles.actions} testID="run-audit-unavailable">
        <Text style={settingsStyles.rowError} accessibilityRole="alert">
          {t("Could not read the activity log.")}
        </Text>
        <Button variant="outline" size="sm" onPress={onRetry} testID="run-audit-retry">
          {t("Retry")}
        </Button>
      </View>
    );
  if (!empty) return null;
  return (
    <Text style={styles.note} testID="run-audit-empty">
      {filtered ? t("Nothing matches this filter") : t("No runs recorded yet")}
    </Text>
  );
}

function RunAuditRow({ entry }: { entry: SongRunAuditEntry }) {
  const { t } = useTranslation();
  const exact = new Date(entry.at).toLocaleString();
  const failed = entry.phase === "failed";
  const who = t(initiatorLabel(entry.initiator.kind));
  return (
    <View
      style={styles.entry}
      accessible
      accessibilityLabel={`${entry.botId}, ${who}, ${entry.action}, ${failed ? t("Failed") : t("Started")}, ${exact}`}
      testID={`run-audit-row-${entry.seq}`}
    >
      <Text style={settingsStyles.rowTitle}>
        {entry.botId} · {entry.action}
      </Text>
      <Text style={settingsStyles.rowHint}>
        {who}
        {failed ? ` · ${t("Failed")}` : ""}
      </Text>
      <Text style={settingsStyles.rowHint}>
        {formatTimeAgo(new Date(entry.at))} · {exact}
      </Text>
      <Text selectable style={settingsStyles.rowHint} testID={`run-audit-reference-${entry.seq}`}>
        {t("botsStanding.list.reference", { ref: runAuditReference(entry.runId) })}
      </Text>
      {failed && entry.detail ? <Text style={settingsStyles.rowError}>{entry.detail}</Text> : null}
    </View>
  );
}

export function RunAuditPanel({
  client,
  canAsk = false,
}: {
  client: RunAuditClient;
  /** True when the computer can turn a question into filters (ADR-0348). */
  canAsk?: boolean;
}) {
  const { t } = useTranslation();
  const [unattended, setUnattended] = useState(false);
  const [answer, setAnswer] = useState<SongRunAuditAnswer | null>(null);
  const asked = answer && answerApplies(answer) ? answer.filters : null;
  // A question's filters replace the switch until they are cleared, so nothing applies unseen.
  const filters = useMemo(
    () => asked ?? (unattended ? { unattended: true } : {}),
    [asked, unattended],
  );
  const audit = useRunAudit(client, filters);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const exportCsv = useCallback(async () => {
    setExporting(true);
    setExportError(false);
    try {
      const result = await client.songRunAudit({
        action: "export",
        query: filters,
      });
      if (result.type !== "csv") throw new Error("SONG_RUN_AUDIT_UNAVAILABLE");
      downloadCsv(result.csv);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }, [client, filters]);

  const empty = audit.status === "ready" && audit.entries.length === 0;
  return (
    <SettingsSection title={t("Activity log")} testID="run-audit">
      <SettingsCard>
        {canAsk ? <AskActivityLog client={client} answer={answer} onAnswer={setAnswer} /> : null}
        {asked ? null : (
          <SettingsRow label={t("Automated runs only")} hint={t("Hide runs you started yourself.")}>
            <Switch
              value={unattended}
              onValueChange={setUnattended}
              accessibilityLabel={t("Automated runs only")}
              testID="run-audit-unattended"
            />
          </SettingsRow>
        )}
        <RunAuditStatus
          status={audit.status}
          empty={empty}
          filtered={emptyStateKey(unattended || asked !== null) === "filtered"}
          onRetry={audit.reload}
        />
        {audit.status === "ready"
          ? audit.entries.map((entry) => <RunAuditRow key={entry.seq} entry={entry} />)
          : null}
        {audit.status === "ready" && audit.moreFailed ? (
          <Text style={styles.note} accessibilityRole="alert">
            {t("Could not load more.")}
          </Text>
        ) : null}
        {audit.status === "ready" && audit.next !== null ? (
          <View style={styles.actions}>
            <Button
              variant="outline"
              size="sm"
              onPress={audit.loadMore}
              disabled={audit.loadingMore}
              testID="run-audit-more"
            >
              {audit.loadingMore ? t("Loading...") : t("Load more")}
            </Button>
          </View>
        ) : null}
        {isWeb && audit.status === "ready" && !empty ? (
          <View style={styles.actions}>
            <Button
              variant="outline"
              size="sm"
              onPress={exportCsv}
              disabled={exporting}
              testID="run-audit-export"
            >
              {exporting ? t("Exporting...") : t("Export CSV")}
            </Button>
            {exportError ? (
              <Text style={settingsStyles.rowError} accessibilityRole="alert">
                {t("Could not export the log.")}
              </Text>
            ) : null}
          </View>
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  note: {
    paddingVertical: theme.spacing[4],
    paddingHorizontal: theme.spacing[4],
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  entry: {
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  actions: {
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    gap: theme.spacing[2],
    alignItems: "flex-start",
  },
}));
