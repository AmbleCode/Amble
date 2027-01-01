import { useCallback, useMemo, useState, type ReactNode } from "react";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { useSessionStore } from "@/stores/session-store";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Switch } from "@/components/ui/switch";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { RetainedPanel } from "@/components/retained-panel";
import {
  GitCommitDetails,
  GitBlameView,
  GitCommitActions,
  useGitRepositoryReads,
  repositoryCommit,
  filterGitRepositoryCommits,
  type GitOperationKind,
  useGitToolsCopy,
} from "@/git/native-tools";
import { GitReadStatus } from "@/git/native-tools";
import { LegacyRepositoryHistory } from "./history";
import { RepositoryHistoryRow } from "./history-row";
import { RepositoryGraph } from "./history-graph";
import { useBranchGraphSupported, useHistoryScopeOptions } from "./history-scopes";
import { RepositoryListHeader, repositoryStyles as styles } from "./list-kit";
import type { RepositoryState } from "./state";
interface Props {
  serverId: string;
  workspaceId?: string;
  cwd: string;
  state: RepositoryState;
  onStateChange: (state: RepositoryState) => void;
  onOpenCommit: (sha: string) => void;
  nativeSupported?: boolean;
  nativeEnabled?: boolean;
  onOpenOperation?: (kind: GitOperationKind, seed?: Record<string, string>) => void;
  railHeader?: ReactNode;
}
export function RepositoryHistory(props: Props) {
  const supported = useSessionStore(
    (store) => store.sessions[props.serverId]?.serverInfo?.features?.gitToolsHistory === true,
  );
  const graph = useBranchGraphSupported(props.serverId);
  if (graph && props.state.historyScope === "graph") return <RepositoryGraph {...props} />;
  if (!supported || !props.workspaceId) return <LegacyRepositoryHistory {...props} />;
  return (
    <View style={styles.container}>
      <RetainedPanel active={props.state.historyScope !== "ahead"}>
        <NativeHistory
          {...props}
          workspaceId={props.workspaceId}
          railHeader={props.state.historyScope !== "ahead" ? props.railHeader : undefined}
        />
      </RetainedPanel>
      <RetainedPanel active={props.state.historyScope === "ahead"}>
        <LegacyRepositoryHistory
          {...props}
          railHeader={props.state.historyScope === "ahead" ? props.railHeader : undefined}
        />
      </RetainedPanel>
    </View>
  );
}
function NativeHistory({
  serverId,
  workspaceId,
  cwd,
  state,
  onStateChange,
  onOpenCommit,
  nativeSupported,
  nativeEnabled,
  onOpenOperation,
  railHeader,
}: Props & { workspaceId: string }) {
  const copy = useGitToolsCopy();
  const { t } = useTranslation();
  const features = useSessionStore((store) => store.sessions[serverId]?.serverInfo?.features);
  const [width, setWidth] = useState(0);
  const bodyStyle = useMemo(
    () => ({
      flex: 1,
      minHeight: 0,
      flexDirection: width >= 760 ? ("row" as const) : ("column" as const),
    }),
    [width],
  );
  const layout = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const query = useMemo(
    () => ({
      kind: "history" as const,
      limit: 50,
      ...(state.historyRef ? { ref: state.historyRef } : {}),
      ...(state.historyPath
        ? { path: state.historyPath, followRenames: state.historyFollowRenames }
        : {}),
    }),
    [state.historyRef, state.historyPath, state.historyFollowRenames],
  );
  const runtime = useGitRepositoryReads({
    serverId,
    workspaceId,
    kind: "history",
    query,
    revision: 0,
    enabled: state.historyReadView === "history",
  });
  const page = runtime.state.page?.kind === "history" ? runtime.state.page.data : null;
  const commits = useMemo(() => page?.entries.map(repositoryCommit) ?? [], [page]);
  const filtered = useMemo(
    () => filterGitRepositoryCommits(commits, state.historyQuery, "recent"),
    [commits, state.historyQuery],
  );
  const selected = commits.find((commit) => commit.sha === state.selectedCommitSha);
  const change = useCallback(
    (patch: Partial<RepositoryState>) => onStateChange({ ...state, ...patch }),
    [state, onStateChange],
  );
  const search = useCallback((historyQuery: string) => change({ historyQuery }), [change]);
  const scope = useCallback(
    (historyScope: RepositoryState["historyScope"]) => change({ historyScope }),
    [change],
  );
  const select = useCallback(
    (selectedCommitSha: string) =>
      change({
        selectedCommitSha,
        historySelectedFile: null,
        historyParent: null,
        historyReadView: "history",
      }),
    [change],
  );
  const parent = useCallback((historyParent: number) => change({ historyParent }), [change]);
  const file = useCallback(
    (historySelectedFile: string) => change({ historySelectedFile }),
    [change],
  );
  const fileHistory = useCallback(
    (historyPath: string) => change({ historyPath, historyFollowRenames: false }),
    [change],
  );
  const clearPath = useCallback(
    () => change({ historyPath: "", historyFollowRenames: false }),
    [change],
  );
  const follow = useCallback(
    (historyFollowRenames: boolean) => change({ historyFollowRenames }),
    [change],
  );
  const blame = useCallback(
    (historyBlamePath: string) =>
      change({
        historyReadView: "blame",
        historyBlamePath,
        historyBlameCommit: state.selectedCommitSha,
        historyBlameSelectedFile: state.historySelectedFile,
        historyBlameParent: state.historyParent,
        historyBlameDetailScroll: state.historyDetailScroll,
      }),
    [
      change,
      state.selectedCommitSha,
      state.historySelectedFile,
      state.historyParent,
      state.historyDetailScroll,
    ],
  );
  const back = useCallback(
    () =>
      change({
        historyReadView: "history",
        selectedCommitSha: state.historyBlameCommit,
        historySelectedFile: state.historyBlameSelectedFile,
        historyParent: state.historyBlameParent,
        historyDetailScroll: state.historyBlameDetailScroll,
        historyBackToBlame: false,
      }),
    [
      change,
      state.historyBlameCommit,
      state.historyBlameSelectedFile,
      state.historyBlameParent,
      state.historyBlameDetailScroll,
    ],
  );
  const openBlameCommit = useCallback(
    (selectedCommitSha: string) =>
      change({
        selectedCommitSha,
        historyReadView: "history",
        historyBackToBlame: true,
        historySelectedFile: null,
        historyParent: null,
      }),
    [change],
  );
  const backToBlame = useCallback(
    () => change({ historyReadView: "blame", historyBackToBlame: false }),
    [change],
  );
  const range = useCallback(
    (startLine: number) => change({ historyBlameStart: String(startLine) }),
    [change],
  );
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const more = useCallback(() => {
    void runtime.model.next();
  }, [runtime.model]);
  const older = useCallback(() => {
    void runtime.model.continueFromNext();
  }, [runtime.model]);
  const open = useCallback(() => {
    if (state.selectedCommitSha) onOpenCommit(state.selectedCommitSha);
  }, [state.selectedCommitSha, onOpenCommit]);
  const scopes = useHistoryScopeOptions(useBranchGraphSupported(serverId));
  const detail = nativeCommitDetail({
    state,
    selected,
    serverId,
    workspaceId,
    cwd,
    onCheckedOut: refresh,
    nativeSupported,
    nativeEnabled,
    onOpenOperation,
    backToBlame,
    open,
    parent,
    file,
    fileHistory,
    blame,
    features,
    copy,
  });
  if (
    state.historyReadView === "blame" &&
    state.historyBlamePath &&
    state.historyBlameCommit &&
    features?.gitToolsBlame === true
  )
    return (
      <GitBlameView
        serverId={serverId}
        workspaceId={workspaceId}
        path={state.historyBlamePath}
        oid={state.historyBlameCommit}
        startLine={Number(state.historyBlameStart)}
        count={Number(state.historyBlameCount)}
        onRangeChange={range}
        onBack={back}
        onOpenCommit={openBlameCommit}
      />
    );
  return (
    <View style={styles.container} onLayout={layout} testID="repository-history">
      <View style={bodyStyle}>
        <View
          style={width >= 760 ? historyStyles.rail : styles.container}
          testID="repository-history-rail"
        >
          {railHeader}
          <RepositoryListHeader>
            <Text
              style={styles.muted}
              selectable
            >{`${state.historyRef || "HEAD"} ${page?.resolvedRef.slice(0, 7) ?? ""}`}</Text>
            {historyPathControls(state, page, clearPath, follow, copy)}
            <SearchField
              value={state.historyQuery}
              onChangeText={search}
              placeholder={copy("Search loaded commits")}
              accessibilityLabel={copy("Search history")}
              clearAccessibilityLabel={copy("Clear search")}
              testID="repository-history-search"
              style={styles.search}
            />
            <SegmentedControl value="recent" options={scopes} onValueChange={scope} size="sm" />
            <Text style={styles.muted}>
              {copy("Showing {{count}} commits. Search covers loaded commits only.", {
                count: commits.length,
              })}
            </Text>
            <GitReadStatus state={runtime.state} retry={refresh} />
          </RepositoryListHeader>
          <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
            {filtered.map((commit) => (
              <View key={commit.sha}>
                <RepositoryHistoryRow
                  commit={commit}
                  selected={state.selectedCommitSha === commit.sha}
                  onSelect={select}
                />
              </View>
            ))}
            {page && !filtered.length ? (
              <Text style={styles.muted}>{copy("No matching loaded commits.")}</Text>
            ) : null}
            {runtime.state.canNext ? (
              <Button
                variant="outline"
                onPress={commits.length >= 1000 ? older : more}
                disabled={runtime.state.load !== "loaded"}
              >
                {copy(commits.length >= 1000 ? "Continue to older commits" : "Load more")}
              </Button>
            ) : null}
          </ScrollView>
        </View>
        {width >= 760 || detail ? (
          <View style={historyStyles.detail}>
            {detail ?? (
              <View style={historyStyles.empty}>
                <Text style={styles.title}>
                  {t("workspaceChrome.panels.repository.selectCommit")}
                </Text>
                <Text style={styles.muted}>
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

const historyStyles = StyleSheet.create((theme) => ({
  rail: {
    width: 320,
    minHeight: 0,
    backgroundColor: theme.colors.surface1,
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
  },
  detail: { flex: 1, minWidth: 0, backgroundColor: theme.colors.surface0 },
  empty: {
    flex: 1,
    padding: theme.spacing[6],
    gap: theme.spacing[2],
    alignItems: "center",
    justifyContent: "center",
  },
}));

interface DetailProps extends Pick<
  Props,
  "serverId" | "nativeSupported" | "nativeEnabled" | "onOpenOperation" | "state"
> {
  workspaceId: string;
  cwd: string;
  onCheckedOut: () => void;
  selected: import("@/git/native-tools").GitRepositoryCommit | undefined;
  backToBlame: () => void;
  open: () => void;
  parent: (parent: number) => void;
  file: (path: string) => void;
  fileHistory: (path: string) => void;
  blame: (path: string) => void;
  copy: ReturnType<typeof useGitToolsCopy>;
  features: { gitToolsCommitDetails?: boolean; gitToolsBlame?: boolean } | undefined;
}
function nativeCommitDetail({
  state,
  selected,
  serverId,
  workspaceId,
  cwd,
  onCheckedOut,
  nativeSupported,
  nativeEnabled,
  onOpenOperation,
  backToBlame,
  open,
  parent,
  file,
  fileHistory,
  blame,
  features,
  copy,
}: DetailProps) {
  return state.selectedCommitSha ? (
    <View style={styles.container} testID="repository-commit-detail">
      <RepositoryListHeader>
        {state.historyBackToBlame ? (
          <Button variant="ghost" style={styles.action} onPress={backToBlame}>
            {copy("Back to blame")}
          </Button>
        ) : null}
        <Text style={styles.title} selectable testID="repository-commit-summary">
          {selected?.subject ?? state.selectedCommitSha}
        </Text>
        {selected ? (
          <Text style={styles.muted}>
            {selected.authorName} ·{" "}
            {selected.authorDate ? new Date(selected.authorDate).toLocaleDateString() : ""}
          </Text>
        ) : null}
        <Text style={styles.mono} selectable>
          {state.selectedCommitSha}
        </Text>
        {nativeSupported && onOpenOperation ? (
          <GitCommitActions
            commitRef={state.selectedCommitSha}
            enabled={Boolean(nativeEnabled)}
            open={onOpenOperation}
            serverId={serverId}
            cwd={cwd}
            onCheckedOut={onCheckedOut}
          />
        ) : null}
        <Button variant="outline" size="sm" style={styles.action} onPress={open}>
          {copy("Open commit")}
        </Button>
      </RepositoryListHeader>
      {features?.gitToolsCommitDetails === true ? (
        <GitCommitDetails
          serverId={serverId}
          workspaceId={workspaceId}
          oid={state.selectedCommitSha}
          parent={state.historyParent}
          selectedPath={state.historySelectedFile}
          onParent={parent}
          onSelectPath={file}
          onFileHistory={fileHistory}
          onBlame={features.gitToolsBlame === true ? blame : undefined}
        />
      ) : (
        <Text style={styles.muted}>
          {copy("This computer needs an update to show native commit details.")}
        </Text>
      )}
    </View>
  ) : null;
}

function historyPathControls(
  state: RepositoryState,
  page: import("@getpaseo/protocol/git-tools").GitToolsHistoryPage | null,
  clearPath: () => void,
  follow: (value: boolean) => void,
  copy: ReturnType<typeof useGitToolsCopy>,
) {
  return state.historyPath ? (
    <View>
      <Button
        variant="ghost"
        style={styles.action}
        onPress={clearPath}
      >{`${state.historyPath} ×`}</Button>
      <View style={styles.controls}>
        <Switch
          value={state.historyFollowRenames}
          onValueChange={follow}
          accessibilityLabel={copy("Follow renames")}
        />
        <Text style={styles.muted}>{copy("Follow renames")}</Text>
      </View>
      <Text style={styles.muted}>
        {copy(
          page?.renameFollowing === "followed" ? "Following renames" : "Renames are not followed",
        )}
      </Text>
    </View>
  ) : null;
}
