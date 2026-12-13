import { useCallback, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Text,
  View,
  type ListRenderItemInfo,
  type PressableStateCallbackType,
} from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SearchField } from "@/components/ui/search-field";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import type { Theme } from "@/styles/theme";
import {
  formatSearchResultLabel,
  splitSearchSnippet,
  type FileSearchMatch,
} from "@/file-explorer/search";
import { useWorkspaceFileSearch } from "./use-file-search";
import { WORKSPACE_TREE_ICON_SIZE } from "@/components/tree-primitives";

const ThemedSpinner = withUnistyles(LoadingSpinner);
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export interface FileExplorerSearchProps {
  serverId: string;
  workspaceRoot: string;
  isCompact: boolean;
  onOpenResult: (match: FileSearchMatch) => void;
  children: ReactNode;
}

interface ResultRowProps {
  match: FileSearchMatch;
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
  onPress: (match: FileSearchMatch) => void;
}

function ResultRow({ match, query, matchCase, wholeWord, regex, onPress }: ResultRowProps) {
  const label = formatSearchResultLabel(match);
  const snippet = useMemo(
    () => splitSearchSnippet(match, { query, matchCase, wholeWord, regex }),
    [match, query, matchCase, wholeWord, regex],
  );
  const handlePress = useCallback(() => onPress(match), [match, onPress]);
  const style = useCallback(
    ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.resultRow,
      (Boolean(hovered) || pressed) && styles.resultRowActive,
    ],
    [],
  );

  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={`Open ${label}`}
      onPress={handlePress}
      style={style}
      testID="file-search-result"
    >
      <View style={styles.resultIcon}>
        <MaterialFileIcon fileName={match.path} size={WORKSPACE_TREE_ICON_SIZE} />
      </View>
      <View style={styles.resultBody}>
        <Text style={styles.resultPath} numberOfLines={1}>
          {label}
        </Text>
        {snippet ? (
          <Text style={styles.resultPreview} numberOfLines={1}>
            {snippet.before}
            <Text style={styles.resultHighlight}>{snippet.match}</Text>
            {snippet.after}
          </Text>
        ) : null}
      </View>
    </PressHighlight>
  );
}

/**
 * The Files panel search rail: one root-wide query, inline match controls and the
 * results area. It renders its `children` (the explorer tree) whenever no query
 * is active, so the search section lives above the tree without displacing it.
 */
export function FileExplorerSearch({
  serverId,
  workspaceRoot,
  isCompact,
  onOpenResult,
  children,
}: FileExplorerSearchProps) {
  const { t } = useTranslation();
  const {
    state,
    isSupported,
    query,
    setQuery,
    matchCase,
    toggleMatchCase,
    wholeWord,
    toggleWholeWord,
    regex,
    toggleRegex,
    retry,
  } = useWorkspaceFileSearch({ serverId, workspaceRoot, enabled: true });

  const isQueryActive = query.trim().length > 0;

  const renderResult = useCallback(
    (info: ListRenderItemInfo<FileSearchMatch>) => (
      <ResultRow
        match={info.item}
        query={query}
        matchCase={matchCase}
        wholeWord={wholeWord}
        regex={regex}
        onPress={onOpenResult}
      />
    ),
    [matchCase, onOpenResult, query, regex, wholeWord],
  );

  const resultKeyExtractor = useCallback(
    (match: FileSearchMatch, index: number) =>
      `${match.path}:${match.line ?? 0}:${match.column ?? 0}:${index}`,
    [],
  );

  const renderResultsContent = () => {
    if (state.status === "error") {
      return (
        <View style={styles.centerState} testID="file-search-error">
          <Text style={styles.errorText}>{t("workspace.fileExplorer.search.states.error")}</Text>
          <Button variant="outline" size="sm" onPress={retry} testID="file-search-retry">
            {t("common.actions.retry")}
          </Button>
        </View>
      );
    }
    if (state.status === "loading") {
      return (
        <View style={styles.centerState} testID="file-search-loading">
          <ThemedSpinner size="small" uniProps={mutedColorMapping} />
          <Text style={styles.statusText}>
            {t("workspace.fileExplorer.search.states.searching")}
          </Text>
        </View>
      );
    }
    return (
      <FlatList
        style={styles.resultsList}
        data={state.results}
        renderItem={renderResult}
        keyExtractor={resultKeyExtractor}
        contentContainerStyle={styles.resultsContent}
        testID="file-search-results"
        initialNumToRender={24}
        maxToRenderPerBatch={40}
        windowSize={12}
      />
    );
  };

  const statusLine = useMemo(() => {
    if (state.status === "loading") return t("workspace.fileExplorer.search.states.searching");
    if (state.status === "empty")
      return state.unavailableModes?.length ? "" : t("workspace.fileExplorer.search.states.empty");
    if (state.status === "results") {
      const parts = [
        t("workspace.fileExplorer.search.status.results", { count: state.results.length }),
      ];
      if (state.truncated) parts.push(t("workspace.fileExplorer.search.status.truncated"));
      if (state.skipped > 0) {
        parts.push(t("workspace.fileExplorer.search.status.skipped", { count: state.skipped }));
      }
      return parts.join(" · ");
    }
    return "";
  }, [state, t]);

  const matchControls = useMemo(
    () => (
      <View style={styles.toggleGroup}>
        <ToolbarButton
          label={t("workspace.fileExplorer.search.accessibility.matchCase")}
          selected={matchCase}
          aria-pressed={matchCase}
          compact={isCompact}
          onPress={toggleMatchCase}
          testID="file-search-match-case"
        >
          <Text
            style={[styles.toggleLabel, matchCase && styles.toggleLabelActive]}
            testID="file-search-match-case-label"
          >
            Aa
          </Text>
        </ToolbarButton>
        <ToolbarButton
          label={t("workspace.fileExplorer.search.accessibility.matchWholeWord")}
          selected={wholeWord}
          aria-pressed={wholeWord}
          compact={isCompact}
          onPress={toggleWholeWord}
          testID="file-search-whole-word"
        >
          <Text
            style={[styles.toggleLabel, wholeWord && styles.toggleLabelActive]}
            testID="file-search-whole-word-label"
          >
            ab
          </Text>
        </ToolbarButton>
        <ToolbarButton
          label={t("workspace.fileExplorer.search.accessibility.regex")}
          selected={regex}
          aria-pressed={regex}
          compact={isCompact}
          onPress={toggleRegex}
          testID="file-search-regex"
        >
          <Text
            style={[styles.toggleLabel, regex && styles.toggleLabelActive]}
            testID="file-search-regex-label"
          >
            .*
          </Text>
        </ToolbarButton>
      </View>
    ),
    [isCompact, matchCase, regex, t, toggleMatchCase, toggleRegex, toggleWholeWord, wholeWord],
  );

  return (
    <View style={styles.container}>
      {isSupported ? (
        <View style={styles.searchRail}>
          <SearchField
            style={styles.searchField}
            value={query}
            onChangeText={setQuery}
            placeholder={t("workspace.fileExplorer.search.placeholders.all")}
            accessibilityLabel={t("workspace.fileExplorer.search.accessibility.searchAll")}
            clearAccessibilityLabel={t("workspace.fileExplorer.search.accessibility.clearQuery")}
            testID="file-search-input"
            clearTestID="file-search-clear"
            trailing={matchControls}
          />
        </View>
      ) : (
        <Text style={styles.unavailable} testID="file-search-unavailable">
          {t("workspace.fileExplorer.search.states.hostUpdate")}
        </Text>
      )}

      {isSupported && isQueryActive ? (
        <View style={styles.resultsArea}>
          {state.unavailableModes?.length === 1 ? (
            <View style={styles.partialState} testID="file-search-partial">
              <Text style={styles.statusText} accessibilityLiveRegion="polite">
                {t(
                  state.unavailableModes[0] === "files"
                    ? "workspace.fileExplorer.search.states.namesUnavailable"
                    : "workspace.fileExplorer.search.states.contentsUnavailable",
                )}
              </Text>
              <Button variant="ghost" size="sm" onPress={retry} testID="file-search-partial-retry">
                {t("common.actions.retry")}
              </Button>
            </View>
          ) : null}
          {renderResultsContent()}
          <Text
            style={styles.statusText}
            accessibilityLiveRegion="polite"
            testID="file-search-status"
          >
            {statusLine}
          </Text>
        </View>
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
  },
  searchRail: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    flexShrink: 0,
  },
  searchField: {
    // This field is stacked vertically; its full height must size the search rail on native.
    flex: 0,
  },
  toggleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
  },
  toggleLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  toggleLabelActive: {
    color: theme.colors.foreground,
  },
  unavailable: {
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  partialState: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    paddingHorizontal: theme.spacing[3],
  },
  resultsArea: {
    flex: 1,
  },
  resultsList: {
    flex: 1,
  },
  resultsContent: {
    paddingVertical: theme.spacing[1],
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[3],
  },
  resultRowActive: {
    backgroundColor: theme.colors.surface2,
  },
  resultIcon: {
    alignItems: "center",
    justifyContent: "center",
  },
  resultBody: {
    flex: 1,
    minWidth: 0,
  },
  resultPath: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  resultPreview: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  resultHighlight: {
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface3,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  errorText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    textAlign: "center",
  },
  statusText: {
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
}));
