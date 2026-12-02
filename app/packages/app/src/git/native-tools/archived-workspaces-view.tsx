import { useCallback } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useGitReadRuntime } from "./use-read-runtime";
import { GitReadStatus } from "./read-status";
import { gitToolsStyles as styles } from "./styles";

type ArchivePage = Awaited<ReturnType<DaemonClient["fetchArchivedWorkspaces"]>>;
const nextCursor = (page: ArchivePage) => page.pageInfo.nextCursor ?? undefined;

export function GitArchivedWorkspaces({
  serverId,
  workspaceId,
  openWorkspace,
}: {
  serverId: string;
  workspaceId: string;
  openWorkspace: (workspaceId: string) => void;
}) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const read = useCallback(
    (client: DaemonClient, cursor?: string) =>
      client.fetchArchivedWorkspaces({
        workspaceId,
        page: { limit: 100, ...(cursor ? { cursor } : {}) },
      }),
    [workspaceId],
  );
  const runtime = useGitReadRuntime({
    serverId,
    workspaceId,
    feature: "gitToolsWorktreeArchiveManagement",
    queryKey: "archived-workspaces",
    enabled: true,
    read,
    nextCursor,
  });
  const refresh = useCallback(() => {
    void runtime.model.refresh();
  }, [runtime.model]);
  const previous = useCallback(() => {
    void runtime.model.previous();
  }, [runtime.model]);
  const next = useCallback(() => {
    void runtime.model.next();
  }, [runtime.model]);
  const available =
    runtime.active &&
    runtime.connected &&
    runtime.authorized &&
    runtime.supported &&
    runtime.state.load === "loaded" &&
    !runtime.state.pending;
  const open = useCallback(
    (id: string) => {
      if (available && runtime.state.page?.entries.some((entry) => entry.id === id))
        openWorkspace(id);
    },
    [available, runtime.state.page, openWorkspace],
  );
  return (
    <View style={styles.root} testID="git-archived-workspaces">
      <GitReadStatus state={runtime.state} retry={refresh} />
      <Text style={[styles.stack, styles.muted]}>
        {t("workspaceChrome.panels.repository.archivesRecovery")}
      </Text>
      <ScrollView style={styles.root}>
        {runtime.state.page?.entries.map((entry) => (
          <ArchivedRow key={entry.id} entry={entry} available={available} open={open} size={size} />
        ))}
        {runtime.state.page?.entries.length === 0 ? (
          <Text style={styles.stack}>{t("workspaceChrome.panels.repository.archivesEmpty")}</Text>
        ) : null}
      </ScrollView>
      <View style={styles.header}>
        <Button
          size={size}
          variant="outline"
          onPress={refresh}
          disabled={
            !runtime.active ||
            !runtime.connected ||
            !runtime.supported ||
            !runtime.authorized ||
            runtime.state.pending
          }
        >
          {t("workspaceChrome.panels.repository.refresh")}
        </Button>
        <Button
          size={size}
          variant="outline"
          onPress={previous}
          disabled={!available || !runtime.state.canPrevious}
        >
          {t("workspaceChrome.panels.repository.archivesPrevious")}
        </Button>
        <Button
          size={size}
          variant="outline"
          onPress={next}
          disabled={!available || !runtime.state.canNext}
        >
          {t("workspaceChrome.panels.repository.archivesNext")}
        </Button>
      </View>
    </View>
  );
}

function ArchivedRow({
  entry,
  available,
  open,
  size,
}: {
  entry: ArchivePage["entries"][number];
  available: boolean;
  open: (id: string) => void;
  size: "md" | "sm";
}) {
  const { t } = useTranslation();
  const onOpen = useCallback(() => open(entry.id), [entry.id, open]);
  return (
    <View style={styles.stack} testID={`git-archived-workspace-${entry.id}`}>
      <Text style={styles.name}>{entry.name}</Text>
      <Text style={styles.muted}>
        {t(
          entry.workspaceKind === "worktree"
            ? "workspaceChrome.panels.repository.worktree"
            : "workspaceChrome.panels.repository.localCheckout",
        )}
        {entry.branch ? ` · ${entry.branch}` : ""}
      </Text>
      <Button
        size={size}
        variant="outline"
        onPress={onOpen}
        disabled={!available}
        accessibilityLabel={t("workspaceChrome.panels.repository.archivesOpenNamed", {
          name: entry.name,
        })}
      >
        {t("workspaceChrome.panels.repository.archivesOpen")}
      </Button>
    </View>
  );
}
