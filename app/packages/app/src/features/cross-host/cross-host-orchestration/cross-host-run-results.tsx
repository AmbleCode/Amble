import { useCallback, useMemo, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import type { CrossHostConflict } from "./conflicts";
import type { CrossHostDispatchProblem, CrossHostDispatchResult } from "./dispatch";
import type { CrossHostDelegationAssignment } from "./plan";
import type { CrossHostWorkerResult } from "./worker-results";

/**
 * Result, conflict and plan surfaces of one cross-host run. They are read-only
 * views over dispatch state the panel owns, kept apart so the run form stays a
 * form: a worker that failed, a claim held by another computer, and a reviewed
 * assignment are all reported, never silently repaired.
 */

/** Per-worker outcome rows keyed by worker slot, so a partial failure stays visible. */
export function CrossHostRunResults({
  results,
  problems,
  displayNameByServer,
  workerResults,
  onRefreshResults,
}: {
  results: readonly CrossHostDispatchResult[];
  problems: readonly CrossHostDispatchProblem[];
  displayNameByServer: Map<string, string>;
  workerResults: readonly CrossHostWorkerResult[] | null;
  onRefreshResults: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const workerByAgent = useMemo(() => {
    const map = new Map<string, CrossHostWorkerResult>();
    for (const worker of workerResults ?? []) map.set(worker.agentId, worker);
    return map;
  }, [workerResults]);
  return (
    <View style={styles.results} testID="cross-host-results">
      <View style={styles.resultHeader}>
        <Text style={styles.rowTitle}>
          {t("settings.host.modelOrchestration.crossHostTask.resultsTitle")}
        </Text>
        <Button
          variant="ghost"
          size="sm"
          onPress={onRefreshResults}
          testID="cross-host-refresh-results"
        >
          {t("settings.host.modelOrchestration.crossHostTask.resultRefresh")}
        </Button>
      </View>
      {results.map((result) => (
        <CrossHostResultRow
          key={`${result.serverId}:${result.slot}`}
          result={result}
          hostName={displayNameByServer.get(result.serverId) ?? result.serverId}
          worker={
            result.status === "dispatched" ? (workerByAgent.get(result.agentId) ?? null) : null
          }
        />
      ))}
      {problems.map((problem) => (
        <CrossHostProblemRow
          key={`${problem.kind}-${problem.serverId}`}
          problem={problem}
          hostName={displayNameByServer.get(problem.serverId) ?? problem.serverId}
        />
      ))}
    </View>
  );
}

/**
 * Peer claim preflight warning. Dispatch waits for an explicit acknowledgement
 * because overlapping edits on one branch are never merged automatically.
 */
export function CrossHostRunConflictWarning({
  conflicts,
  displayNameByServer,
  onCancel,
  onConfirm,
}: {
  conflicts: readonly CrossHostConflict[];
  displayNameByServer: Map<string, string>;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={styles.conflictWarning} testID="cross-host-conflict-warning">
      <Text style={styles.conflictTitle}>
        {t("settings.host.modelOrchestration.crossHostTask.conflictTitle")}
      </Text>
      {conflicts.map((entry) => (
        <Text key={entry.serverId} style={styles.conflictText}>
          {t("settings.host.modelOrchestration.crossHostTask.conflictRow", {
            host: displayNameByServer.get(entry.serverId) ?? entry.serverId,
            count: entry.conflicts.length,
          })}
        </Text>
      ))}
      {conflicts.map((entry) =>
        entry.claims.length > 0 ? (
          <View
            key={`${entry.serverId}-claims`}
            style={styles.conflictClaims}
            testID={`cross-host-conflict-claims-${entry.serverId}`}
          >
            {entry.claims.map((claim) => (
              <View key={claim.claimId} style={styles.conflictClaim}>
                <Text style={styles.conflictText}>
                  {`${displayNameByServer.get(claim.ownerServerId) ?? claim.ownerServerId} · ${claim.branch}`}
                </Text>
                <Text style={styles.conflictPaths}>{claim.paths.join(", ") || "—"}</Text>
                <Text style={styles.hint}>
                  {t("settings.host.peerConsent.inviteExpiresLabel", {
                    time: new Date(claim.expiresAt).toLocaleString(),
                  })}
                </Text>
              </View>
            ))}
          </View>
        ) : null,
      )}
      <Text style={styles.hint}>
        {t("settings.host.modelOrchestration.crossHostTask.conflictHint")}
      </Text>
      <View style={styles.actions}>
        <Button variant="ghost" size="sm" onPress={onCancel} testID="cross-host-conflict-cancel">
          {t("common.actions.cancel")}
        </Button>
        <Button
          variant="default"
          size="sm"
          onPress={onConfirm}
          testID="cross-host-confirm-conflicts"
        >
          {t("settings.host.modelOrchestration.crossHostTask.conflictConfirm")}
        </Button>
      </View>
    </View>
  );
}

/** The coordinator's reviewed assignments. Reading them triggers no provider call. */
export function CrossHostRunPlanReview({
  assignments,
  displayNameByServer,
}: {
  assignments: readonly CrossHostDelegationAssignment[];
  displayNameByServer: Map<string, string>;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <View style={styles.planReview} testID="cross-host-plan-review">
      <Text style={styles.rowTitle}>
        {t("settings.host.modelOrchestration.crossHostTask.plannedWork")}
      </Text>
      {assignments.map((assignment) => (
        <View key={assignment.serverId} style={styles.planReviewRow}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {displayNameByServer.get(assignment.serverId) ?? assignment.serverId}
          </Text>
          <Text style={styles.planReviewPrompt} numberOfLines={3}>
            {assignment.prompt}
          </Text>
        </View>
      ))}
    </View>
  );
}

function CrossHostResultRow({
  result,
  hostName,
  worker,
}: {
  result: CrossHostDispatchResult;
  hostName: string;
  worker: CrossHostWorkerResult | null;
}): ReactElement {
  const { t } = useTranslation();
  const isDispatched = result.status === "dispatched";
  const handleOpen = useCallback(() => {
    if (result.status === "dispatched") {
      navigateToAgent({ serverId: result.serverId, agentId: result.agentId });
    }
  }, [result]);
  return (
    <View style={styles.resultCard} testID={`cross-host-result-${result.serverId}-${result.slot}`}>
      <View style={styles.resultRow}>
        <Text style={styles.resultHost} numberOfLines={1}>
          {`${hostName} · ${result.provider}/${result.model}`}
        </Text>
        <Text style={isDispatched ? styles.resultOk : styles.resultError} numberOfLines={2}>
          {isDispatched
            ? t("settings.host.modelOrchestration.crossHostTask.resultStatus", {
                status:
                  worker?.status ?? t("settings.host.modelOrchestration.crossHostTask.running"),
              })
            : t("settings.host.modelOrchestration.crossHostTask.failed", {
                message: result.message,
              })}
        </Text>
      </View>
      {isDispatched ? (
        <>
          {worker && !worker.reachable ? (
            <Text style={styles.errorText}>
              {t("settings.host.modelOrchestration.crossHostTask.resultOffline")}
            </Text>
          ) : null}
          {worker?.shortResult ? (
            <Text style={styles.resultText} numberOfLines={4}>
              {worker.shortResult}
            </Text>
          ) : null}
          {worker?.reachable ? (
            <View style={styles.resultFiles}>
              <Text style={styles.resultMeta}>
                {t("settings.host.modelOrchestration.crossHostTask.resultChanges")}
              </Text>
              {worker.files.length === 0 ? (
                <Text style={styles.hint}>
                  {t("settings.host.modelOrchestration.crossHostTask.resultNoChanges")}
                </Text>
              ) : (
                worker.files.map((file) => (
                  <Text key={file.path} style={styles.resultFile} numberOfLines={1}>
                    {`${file.path}  +${file.additions} -${file.deletions}`}
                  </Text>
                ))
              )}
            </View>
          ) : null}
          <View style={styles.actions}>
            <Button
              variant="ghost"
              size="sm"
              onPress={handleOpen}
              testID={`cross-host-open-worker-${result.serverId}-${result.slot}`}
            >
              {t("settings.host.modelOrchestration.crossHostTask.resultOpen")}
            </Button>
          </View>
        </>
      ) : null}
    </View>
  );
}

function CrossHostProblemRow({
  problem,
  hostName,
}: {
  problem: CrossHostDispatchProblem;
  hostName: string;
}): ReactElement {
  const { t } = useTranslation();
  const key = `settings.host.modelOrchestration.crossHostTask.problem.${problem.kind}`;
  return (
    <View style={styles.resultRow}>
      <Text style={styles.resultHost} numberOfLines={1}>
        {hostName}
      </Text>
      <Text style={styles.resultError} numberOfLines={2}>
        {problem.kind === "worker-limit"
          ? t("settings.host.modelOrchestration.crossHostTask.workerLimit")
          : t(key)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  conflictWarning: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.statusWarning,
    backgroundColor: theme.colors.surface1,
  },
  conflictTitle: {
    color: theme.colors.statusWarning,
    fontSize: theme.fontSize.sm,
  },
  conflictText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  conflictClaims: {
    gap: theme.spacing[2],
  },
  conflictClaim: {
    gap: theme.spacing[1],
    paddingLeft: theme.spacing[2],
  },
  conflictPaths: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  errorText: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  planReview: {
    gap: theme.spacing[2],
  },
  planReviewRow: {
    gap: theme.spacing[1],
  },
  planReviewPrompt: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  resultCard: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  resultFile: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  resultFiles: {
    gap: theme.spacing[1],
  },
  resultHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  resultHost: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  resultMeta: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  resultOk: {
    flex: 2,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "right",
  },
  resultError: {
    flex: 2,
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
    textAlign: "right",
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  results: {
    gap: theme.spacing[2],
  },
  resultText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
