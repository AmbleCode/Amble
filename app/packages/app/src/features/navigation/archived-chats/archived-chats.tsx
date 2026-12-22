import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { FetchAgentsEntry } from "@getpaseo/client/internal/daemon-client";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useFetchInfiniteQuery } from "@/data/query";
import { formatTimeAgo } from "@/utils/time";
import {
  archivedChatsListingQueryKey,
  collectArchivedChats,
  fetchArchivedChatsPage,
  isHiddenChat,
  type HiddenChatIds,
  type ArchivedChatsClient,
  type ArchivedChatsPage,
  type ArchivedChatsScope,
} from "./history";

export interface ArchivedChatsProps extends ArchivedChatsScope {
  client: ArchivedChatsClient | null;
  serverId: string | null;
  search: string;
  supportsSearch: boolean;
  hiddenAgentIdsByWorkspace?: HiddenChatIds;
  movedAgentIdsByWorkspace?: HiddenChatIds;
  onOpen: (entry: FetchAgentsEntry) => void;
}

const EMPTY_IDS: HiddenChatIds = {};

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

export function ArchivedChats({
  client,
  serverId,
  workspaceId,
  cwd,
  search,
  supportsSearch,
  hiddenAgentIdsByWorkspace = EMPTY_IDS,
  movedAgentIdsByWorkspace = EMPTY_IDS,
  onOpen,
}: ArchivedChatsProps) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<"archived" | "hidden">("archived");
  const filterOptions = useMemo(
    () => [
      {
        value: "hidden" as const,
        label: t("importSession.hidden.title"),
        testID: "history-filter-hidden",
      },
      {
        value: "archived" as const,
        label: t("importSession.historyFilters.archived"),
        testID: "history-filter-archived",
      },
    ],
    [t],
  );
  const isConnected = Boolean(client && serverId);
  const query = useFetchInfiniteQuery<ArchivedChatsPage, readonly unknown[], string | null>({
    queryKey: archivedChatsListingQueryKey({
      serverId,
      workspaceId,
      cwd,
      search,
      supportsSearch,
      includeActive: true,
    }),
    enabled: isConnected,
    retry: false,
    staleTimeMs: 0,
    // A different key can be another host or scope: never show its pages while this one loads.
    keepPreviousWhen: () => false,
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    queryFn: ({ pageParam }) => {
      if (!client) throw new Error("Archived chat host is disconnected");
      return fetchArchivedChatsPage({
        client,
        cursor: pageParam,
        workspaceId,
        cwd,
        search,
        supportsSearch,
        includeActive: true,
      });
    },
  });
  const entries = useMemo(
    () =>
      collectArchivedChats(query.data?.pages ?? []).filter((entry) =>
        filter === "hidden"
          ? isHiddenChat(entry, serverId, hiddenAgentIdsByWorkspace, movedAgentIdsByWorkspace)
          : Boolean(entry.agent.archivedAt),
      ),
    [query.data, filter, serverId, hiddenAgentIdsByWorkspace, movedAgentIdsByWorkspace],
  );
  const showEmpty =
    isConnected && !query.isPending && !query.isError && !query.hasNextPage && entries.length === 0;
  const messages = filter === "hidden" ? "importSession.hidden" : "importSession.archived";
  const emptyKey = search.trim() ? `${messages}.noMatches` : `${messages}.empty`;

  const { fetchNextPage, isFetchNextPageError, refetch } = query;
  const retry = useCallback(() => {
    if (isFetchNextPageError) void fetchNextPage();
    else void refetch();
  }, [fetchNextPage, isFetchNextPageError, refetch]);
  const loadMore = useCallback(() => void fetchNextPage(), [fetchNextPage]);

  return (
    <View style={styles.container} testID="archived-chats">
      <SegmentedControl
        options={filterOptions}
        value={filter}
        onValueChange={setFilter}
        size="md"
        style={styles.filters}
        testID="history-filters"
      />
      <Text style={styles.status}>{t(`${messages}.hint`)}</Text>
      {!isConnected ? (
        <Text style={styles.status}>{t("workspace.terminal.hostDisconnected")}</Text>
      ) : null}
      {isConnected && query.isPending ? (
        <View style={styles.statusRow}>
          <ThemedLoadingSpinner />
          <Text style={styles.status}>{t(`${messages}.loading`)}</Text>
        </View>
      ) : null}
      {query.isError ? (
        <View style={styles.errorRow} testID="archived-chats-error">
          <Text style={styles.error}>{t(`${messages}.failed`)}</Text>
          <Button
            variant="ghost"
            size="sm"
            onPress={retry}
            disabled={!isConnected || query.isFetching}
            loading={query.isFetching}
            testID="archived-chats-retry"
          >
            {t("common.actions.retry")}
          </Button>
        </View>
      ) : null}
      {isConnected
        ? entries.map((entry) => (
            <ArchivedChatRow
              key={entry.agent.id}
              entry={entry}
              onOpen={onOpen}
              showWorkspace={filter === "hidden"}
            />
          ))
        : null}
      {showEmpty ? (
        <Text style={styles.status} testID="archived-chats-empty">
          {t(emptyKey)}
        </Text>
      ) : null}
      {isConnected && query.hasNextPage ? (
        <Button
          variant="ghost"
          onPress={loadMore}
          disabled={query.isFetching}
          loading={query.isFetchingNextPage}
          testID="archived-chats-load-more"
        >
          {t("importSession.actions.loadMore")}
        </Button>
      ) : null}
    </View>
  );
}

interface ArchivedChatRowProps {
  entry: FetchAgentsEntry;
  onOpen: ArchivedChatsProps["onOpen"];
  showWorkspace: boolean;
}

function ArchivedChatRow({ entry, onOpen, showWorkspace }: ArchivedChatRowProps) {
  const { t } = useTranslation();
  const { agent } = entry;
  const title = agent.title?.trim() || t("importSession.preview.untitledSession");
  const archivedTime = formatTimeAgo(new Date(agent.archivedAt ?? agent.updatedAt));
  const content = useMemo(
    () => (
      <View style={styles.rowContent}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.metadata} numberOfLines={1}>
          {agent.provider} · {archivedTime}
        </Text>
        {showWorkspace ? (
          <Text style={styles.metadata} numberOfLines={2}>
            {entry.project.projectName} · {entry.project.workspaceName}
          </Text>
        ) : null}
      </View>
    ),
    [
      title,
      agent.provider,
      archivedTime,
      showWorkspace,
      entry.project.projectName,
      entry.project.workspaceName,
    ],
  );
  const open = useCallback(() => onOpen(entry), [entry, onOpen]);
  return (
    <Button
      variant="ghost"
      style={styles.row}
      trailing={content}
      accessibilityLabel={t("importSession.archived.open", { title })}
      onPress={open}
      testID={`archived-chat-${agent.id}`}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2] },
  filters: { justifyContent: "center" },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
  },
  status: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingVertical: theme.spacing[2],
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  error: {
    flex: 1,
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  row: {
    justifyContent: "flex-start",
    paddingVertical: theme.spacing[3],
  },
  rowContent: { flex: 1, gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  metadata: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
