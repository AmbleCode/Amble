import { useCallback, useMemo, type ReactNode } from "react";
import { FlatList, Text, View, type ListRenderItemInfo } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { gitTree, type GitTreeRow } from "@getpaseo/protocol/git-history/graph";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useFetchQuery } from "@/data/query";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { GitCommitActions, type GitOperationKind } from "@/git/native-tools";
import { GraphLanes, GRAPH_ROW_HEIGHT, graphWidth } from "./graph-lanes";
import { useHistoryScopeOptions } from "./history-scopes";
import { RepositoryListHeader, RepositoryMessage, repositoryStyles as styles } from "./list-kit";
import type { RepositoryState } from "./state";

const COMMIT_LIMIT = 500;

function graphMessageKey(connected: boolean, failed: boolean) {
  if (!connected) return "workspaceChrome.panels.repository.offline";
  if (failed) return "workspaceChrome.panels.repository.historyError";
  return "workspaceChrome.panels.repository.loading";
}

/** The commit graph of every local and remote branch. */
export function RepositoryGraph({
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
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const query = useFetchQuery({
    queryKey: ["repositoryGraph", serverId, cwd],
    queryFn: async () => {
      if (!client) throw new Error("Host disconnected");
      const output = gitTree.output.parse(
        await client.runGitHistory("read", {
          cwd,
          op: gitTree.name,
          input: { scope: "all", limit: COMMIT_LIMIT },
        }),
      );
      if (output.error) throw new Error("REPOSITORY_GRAPH_UNAVAILABLE");
      return output.rows;
    },
    enabled: active && connected && Boolean(client),
    staleTimeMs: 0,
    dataShape: "list",
    retry: false,
  });
  const rows = query.data;
  const { refetch } = query;
  const refresh = useCallback(() => {
    void refetch();
  }, [refetch]);
  const width = useMemo(() => graphWidth(rows ?? []), [rows]);
  const select = useCallback(
    (sha: string) =>
      onStateChange({
        ...state,
        selectedCommitSha: state.selectedCommitSha === sha ? null : sha,
        historySelectedFile: null,
        historyParent: null,
      }),
    [onStateChange, state],
  );
  const setScope = useCallback(
    (historyScope: RepositoryState["historyScope"]) => onStateChange({ ...state, historyScope }),
    [onStateChange, state],
  );
  const scopes = useHistoryScopeOptions(true);
  const selected = rows?.find((row) => row.hash === state.selectedCommitSha);
  const open = useCallback(() => {
    if (selected) onOpenCommit(selected.hash);
  }, [selected, onOpenCommit]);
  const renderRow = useCallback(
    ({ item, index }: ListRenderItemInfo<GitTreeRow>) => (
      <GraphRow
        row={item}
        previous={rows?.[index - 1]}
        width={width}
        selected={item.hash === state.selectedCommitSha}
        onSelect={select}
      />
    ),
    [rows, width, state.selectedCommitSha, select],
  );
  const empty = useMemo(
    () => <RepositoryMessage message={t("workspaceChrome.panels.repository.noCommits")} />,
    [t],
  );
  const footer = useMemo(
    () => (
      <Text style={[styles.muted, styles.footer]}>
        {t("builtInTools.branchGraph.limit", { total: COMMIT_LIMIT })}
      </Text>
    ),
    [t],
  );
  return (
    <View style={styles.container} testID="repository-history">
      {railHeader}
      <RepositoryListHeader>
        <SegmentedControl
          size="sm"
          value={state.historyScope}
          options={scopes}
          onValueChange={setScope}
        />
        <Button variant="ghost" size="sm" onPress={refresh} disabled={!connected}>
          {t("builtInTools.branchGraph.refresh")}
        </Button>
      </RepositoryListHeader>
      {rows ? (
        <FlatList
          style={styles.container}
          data={rows}
          keyExtractor={rowKey}
          renderItem={renderRow}
          getItemLayout={rowLayout}
          testID="repository-graph"
          ListEmptyComponent={empty}
          ListFooterComponent={footer}
        />
      ) : (
        <RepositoryMessage
          message={t(graphMessageKey(connected, query.isError))}
          onRetry={query.isError && connected ? refresh : undefined}
        />
      )}
      {selected ? (
        <View style={graphStyles.selection} testID="repository-commit-detail">
          <Text style={styles.rowName} numberOfLines={2} selectable>
            {selected.subject}
          </Text>
          <Text style={styles.mono} numberOfLines={1} selectable>
            {selected.hash}
          </Text>
          <View style={styles.controls}>
            <Button size="sm" variant="outline" onPress={open}>
              {t("workspaceChrome.panels.repository.openCommit")}
            </Button>
            {nativeSupported && onOpenOperation ? (
              <GitCommitActions
                commitRef={selected.hash}
                enabled={Boolean(nativeEnabled)}
                open={onOpenOperation}
                serverId={serverId}
                cwd={cwd}
                onCheckedOut={refresh}
              />
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const rowKey = (row: GitTreeRow) => row.hash;
const rowLayout = (_rows: unknown, index: number) => ({
  length: GRAPH_ROW_HEIGHT,
  offset: GRAPH_ROW_HEIGHT * index,
  index,
});

function GraphRow({
  row,
  previous,
  width,
  selected,
  onSelect,
}: {
  row: GitTreeRow;
  previous: GitTreeRow | undefined;
  width: number;
  selected: boolean;
  onSelect: (sha: string) => void;
}) {
  const select = useCallback(() => onSelect(row.hash), [onSelect, row.hash]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Pressable
      style={[graphStyles.row, selected && styles.currentRow]}
      onPress={select}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      testID={`graph-row-${row.hash}`}
    >
      <GraphLanes row={row} previous={previous} width={width} />
      <View style={graphStyles.text}>
        <Text style={styles.rowName} numberOfLines={1}>
          {row.subject}
        </Text>
        <View style={graphStyles.metadata}>
          {row.refs.slice(0, 2).map((ref) => (
            <StatusBadge key={ref} label={ref} size="sm" />
          ))}
          <Text style={[styles.muted, graphStyles.author]} numberOfLines={1}>
            {row.author} · {row.date ? new Date(row.date).toLocaleDateString() : ""}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const graphStyles = StyleSheet.create((theme) => ({
  row: { height: GRAPH_ROW_HEIGHT, flexDirection: "row", overflow: "hidden" },
  text: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    gap: theme.spacing[0.5],
    paddingRight: theme.spacing[3],
  },
  metadata: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  author: { flexShrink: 1 },
  selection: {
    padding: theme.spacing[3],
    gap: theme.spacing[1],
    backgroundColor: theme.colors.surface1,
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
}));
