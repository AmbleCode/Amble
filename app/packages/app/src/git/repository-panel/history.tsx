import { useCallback, useState, type ReactNode } from "react";
import { ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useCheckoutCommitsQuery, type ClassifiedCheckoutCommit } from "@/git/use-commits-query";
import { CommitDiffBody } from "@/git/commit-diff";
import { checkoutCommitsQueryKey } from "@/git/query-keys";
import { filterRepositoryHistory, type RepositoryState } from "./state";
import { RepositoryHistoryRow } from "./history-row";
import { useBranchGraphSupported, useHistoryScopeOptions } from "./history-scopes";
import { GitCommitActions, type GitOperationKind } from "@/git/native-tools";
import { RepositoryListHeader, RepositoryMessage, repositoryStyles as styles } from "./list-kit";

function historyMessageKey(status: string) {
  if (status === "unsupported") return "workspaceChrome.panels.repository.historyUnsupported";
  if (status === "error") return "workspaceChrome.panels.repository.historyError";
  if (status === "connecting") return "workspaceChrome.panels.repository.offline";
  return "workspaceChrome.panels.repository.loading";
}

function CommitSummary({
  commit,
  onOpenCommit,
  showFiles,
  nativeSupported,
  nativeEnabled,
  onOpenOperation,
  serverId,
  cwd,
}: {
  serverId: string;
  cwd: string;
  commit: ClassifiedCheckoutCommit;
  onOpenCommit: (sha: string) => void;
  showFiles: boolean;
  nativeSupported?: boolean;
  nativeEnabled?: boolean;
  onOpenOperation?: (kind: GitOperationKind, seed?: Record<string, string>) => void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpenCommit(commit.sha), [onOpenCommit, commit.sha]);
  return (
    <View
      style={showFiles ? historyStyles.summary : historyStyles.detailSummary}
      testID="repository-commit-summary"
    >
      <Text style={styles.rowName} selectable>
        {commit.subject}
      </Text>
      <Text style={styles.muted}>
        {commit.authorName} · {new Date(commit.authorDate).toLocaleDateString()}
      </Text>
      <Text style={styles.mono} selectable>
        {commit.sha}
      </Text>
      {nativeSupported && onOpenOperation ? (
        <GitCommitActions
          commitRef={commit.sha}
          enabled={Boolean(nativeEnabled)}
          open={onOpenOperation}
          serverId={serverId}
          cwd={cwd}
        />
      ) : null}
      {showFiles ? (
        <>
          <Text style={styles.muted}>
            {t("workspaceChrome.panels.repository.changedFiles", { count: commit.files.length })}
          </Text>
          {commit.files.map((file) => (
            <View key={file.path} style={historyStyles.fileRow}>
              <Text style={[styles.mono, historyStyles.path]} selectable>
                {file.path}
              </Text>
              <Text style={styles.muted}>
                +{file.additions} −{file.deletions}
              </Text>
            </View>
          ))}
        </>
      ) : null}
      <Button size="sm" variant="outline" style={styles.action} onPress={open}>
        {t("workspaceChrome.panels.repository.openCommit")}
      </Button>
    </View>
  );
}

export function LegacyRepositoryHistory({
  serverId,
  cwd,
  state,
  onStateChange,
  onOpenCommit,
  nativeSupported,
  nativeEnabled,
  onOpenOperation,
  railHeader,
}: {
  serverId: string;
  cwd: string;
  state: RepositoryState;
  onStateChange: (state: RepositoryState) => void;
  onOpenCommit: (sha: string) => void;
  nativeSupported?: boolean;
  nativeEnabled?: boolean;
  onOpenOperation?: (kind: GitOperationKind, seed?: Record<string, string>) => void;
  railHeader?: ReactNode;
}) {
  const { t } = useTranslation();
  const active = useRetainedPanelActive();
  const connected = useHostRuntimeIsConnected(serverId);
  const query = useCheckoutCommitsQuery({ serverId, cwd, enabled: active });
  const queryClient = useQueryClient();
  const [width, setWidth] = useState(0);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: checkoutCommitsQueryKey(serverId, cwd) });
  }, [queryClient, serverId, cwd]);
  const commits =
    query.status === "loaded"
      ? filterRepositoryHistory(query.data.commits, state.historyQuery, state.historyScope)
      : [];
  const setSearch = useCallback(
    (historyQuery: string) => onStateChange({ ...state, historyQuery }),
    [onStateChange, state],
  );
  const setScope = useCallback(
    (historyScope: RepositoryState["historyScope"]) => onStateChange({ ...state, historyScope }),
    [onStateChange, state],
  );
  const selectCommit = useCallback(
    (sha: string) =>
      onStateChange({ ...state, selectedCommitSha: state.selectedCommitSha === sha ? null : sha }),
    [onStateChange, state],
  );
  const scopes = useHistoryScopeOptions(useBranchGraphSupported(serverId));
  const selected = commits.find((commit) => commit.sha === state.selectedCommitSha);
  const wide = width >= 760;
  const baseIndex = commits.findIndex((commit) => commit.isOnBase);
  const baseRef = query.status === "loaded" ? query.data.baseRef : null;
  return (
    <View style={styles.container} testID="repository-history" onLayout={onLayout}>
      <View style={historyStyles.body}>
        <View style={wide ? historyStyles.rail : styles.container} testID="repository-history-rail">
          {railHeader}
          <RepositoryListHeader>
            <SearchField
              value={state.historyQuery}
              onChangeText={setSearch}
              placeholder={t("workspaceChrome.panels.repository.searchCommits")}
              accessibilityLabel={t("workspaceChrome.panels.repository.searchHistory")}
              clearAccessibilityLabel={t("workspaceChrome.panels.repository.clearSearch")}
              style={styles.search}
              testID="repository-history-search"
            />
            <SegmentedControl
              size="sm"
              value={state.historyScope}
              options={scopes}
              onValueChange={setScope}
            />
          </RepositoryListHeader>
          {query.status === "loaded" ? (
            <ScrollView style={styles.container}>
              {commits.map((commit, index) => (
                <View key={commit.sha}>
                  {index === baseIndex ? (
                    <Text style={historyStyles.divider}>
                      {baseRef
                        ? t("workspaceChrome.panels.repository.onBaseBranch", { branch: baseRef })
                        : t("workspaceChrome.panels.repository.onBase")}
                    </Text>
                  ) : null}
                  <RepositoryHistoryRow
                    commit={commit}
                    selected={selected?.sha === commit.sha}
                    onSelect={selectCommit}
                  />
                  {!wide && selected?.sha === commit.sha ? (
                    <CommitSummary
                      serverId={serverId}
                      cwd={cwd}
                      commit={commit}
                      onOpenCommit={onOpenCommit}
                      showFiles
                      nativeSupported={nativeSupported}
                      nativeEnabled={nativeEnabled}
                      onOpenOperation={onOpenOperation}
                    />
                  ) : null}
                </View>
              ))}
              {commits.length === 0 ? (
                <RepositoryMessage message={t("workspaceChrome.panels.repository.noCommits")} />
              ) : null}
              <Text style={[styles.muted, styles.footer]}>
                {t("workspaceChrome.panels.repository.historyLimit")}
              </Text>
            </ScrollView>
          ) : (
            <RepositoryMessage
              message={t(historyMessageKey(query.status))}
              onRetry={query.status === "error" && connected ? refresh : undefined}
            />
          )}
        </View>
        {wide ? (
          <View style={historyStyles.detail} testID="repository-commit-detail">
            {selected ? (
              <>
                <CommitSummary
                  serverId={serverId}
                  cwd={cwd}
                  commit={selected}
                  onOpenCommit={onOpenCommit}
                  showFiles={false}
                  nativeSupported={nativeSupported}
                  nativeEnabled={nativeEnabled}
                  onOpenOperation={onOpenOperation}
                />
                <CommitDiffBody
                  key={selected.sha}
                  serverId={serverId}
                  cwd={cwd}
                  sha={selected.sha}
                />
              </>
            ) : (
              <View style={historyStyles.emptyDetail}>
                <Text style={styles.title}>
                  {t("workspaceChrome.panels.repository.selectCommit")}
                </Text>
                <Text style={[styles.muted, historyStyles.emptyHint]}>
                  {t("workspaceChrome.panels.repository.selectCommitHint")}
                </Text>
              </View>
            )}
          </View>
        ) : null}
      </View>
    </View>
  );
}
export const RepositoryHistory = LegacyRepositoryHistory;
const historyStyles = StyleSheet.create((theme) => ({
  body: { flex: 1, minHeight: 0, flexDirection: "row" },
  rail: {
    width: 320,
    minHeight: 0,
    backgroundColor: theme.colors.surface1,
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
  },
  detail: { flex: 1, minWidth: 0, backgroundColor: theme.colors.surface0 },
  emptyDetail: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[6],
    gap: theme.spacing[2],
  },
  emptyHint: { textAlign: "center" },
  summary: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface2,
  },
  detailSummary: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  divider: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    backgroundColor: theme.colors.surface2,
  },
  fileRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  path: { flex: 1, minWidth: 0 },
}));
