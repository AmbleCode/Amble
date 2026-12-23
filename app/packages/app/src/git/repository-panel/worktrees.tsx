import { Suspense, useCallback, useMemo, useState, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  useHasHydratedWorkspaces,
  useWorkspace,
  useWorkspaceKeys,
} from "@/stores/session-store-hooks";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import {
  buildHostWorkspaceRoute,
  buildHostWorkspaceRecoveryRoute,
  buildNewWorkspaceRoute,
} from "@/utils/host-routes";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import {
  GitArchivedWorkspaces,
  GitRegisteredWorktrees,
  type GitToolsModel,
  type GitToolsState,
} from "@/git/native-tools";
import { useWorkspaceArchive } from "@/workspace/use-workspace-archive";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { redirectIfArchivingActiveWorkspace } from "@/utils/sidebar-workspace-archive-redirect";
import { RetainedPanel, useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isRepositoryWorkspace } from "./state";
import { RepositoryListHeader, RepositoryMessage, repositoryStyles as styles } from "./list-kit";

function RepositoryWorkspaceRow({
  serverId,
  workspaceKey,
  selected,
  details,
  present = true,
  archiveAllowed = false,
}: {
  serverId: string;
  workspaceKey: string;
  selected: WorkspaceDescriptor;
  details?: ReactNode;
  present?: boolean;
  archiveAllowed?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const connected = useHostRuntimeIsConnected(serverId);
  const workspace = useWorkspace(serverId, workspaceKey);
  const current = workspace?.id === selected.id;
  const accessibilityState = useMemo(
    () => ({ selected: current, disabled: !connected || current || !present }),
    [current, connected, present],
  );
  const openWorkspace = useCallback(() => {
    if (workspace && present) router.push(buildHostWorkspaceRoute(serverId, workspace.id) as Href);
  }, [router, serverId, workspace, present]);
  if (!isRepositoryWorkspace(workspace, selected.projectId)) return null;
  return (
    <View>
      <Pressable
        style={[styles.row, workspace.id === selected.id && styles.currentRow]}
        testID={`repository-worktree-${workspace.id}`}
        accessibilityRole="button"
        accessibilityLabel={workspace.name}
        accessibilityState={accessibilityState}
        disabled={!connected || workspace.id === selected.id || !present}
        onPress={openWorkspace}
      >
        <View style={styles.rowDetails}>
          <Text style={styles.rowName}>{workspace.name}</Text>
          <Text style={styles.muted}>
            {t(
              workspace.workspaceKind === "worktree"
                ? "workspaceChrome.panels.repository.worktree"
                : "workspaceChrome.panels.repository.localCheckout",
            )}
            {workspace.gitRuntime?.currentBranch ? ` · ${workspace.gitRuntime.currentBranch}` : ""}
          </Text>
          <Text style={styles.mono} selectable>
            {workspace.workspaceDirectory}
          </Text>
          {workspace.gitRuntime?.isDirty === true ? (
            <Text style={styles.muted}>{t("workspaceChrome.panels.repository.uncommitted")}</Text>
          ) : null}
          {workspace.diffStat ? (
            <Text style={styles.muted}>
              +{workspace.diffStat.additions} −{workspace.diffStat.deletions}
            </Text>
          ) : null}
          {workspace.githubRuntime?.pullRequest?.number ? (
            <Text style={styles.muted}>
              #{workspace.githubRuntime.pullRequest.number} ·{" "}
              {workspace.githubRuntime.pullRequest.state}
            </Text>
          ) : null}
        </View>
        {workspace.id === selected.id ? (
          <StatusBadge label={t("workspaceChrome.panels.repository.current")} />
        ) : (
          <Text style={styles.muted}>›</Text>
        )}
      </Pressable>
      {details}
      <RepositoryWorkspaceArchive
        serverId={serverId}
        workspace={workspace}
        enabled={archiveAllowed}
      />
    </View>
  );
}

function RepositoryWorkspaceArchive({
  serverId,
  workspace,
  enabled,
}: {
  serverId: string;
  workspace: WorkspaceDescriptor;
  enabled: boolean;
}) {
  const { t } = useTranslation();
  const active = useRetainedPanelActive();
  const connected = useHostRuntimeIsConnected(serverId);
  const selection = useActiveWorkspaceSelection();
  const supported = useSessionStore(
    (store) =>
      store.sessions[serverId]?.serverInfo?.features?.gitToolsWorktreeArchiveManagement === true,
  );
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const onArchiveStarted = useCallback(() => {
    redirectIfArchivingActiveWorkspace({
      serverId,
      workspaceId: workspace.id,
      activeWorkspaceSelection: selection,
    });
  }, [serverId, workspace.id, selection]);
  const available = enabled && active && connected && supported;
  const archive = useWorkspaceArchive({
    serverId,
    workspaceId: workspace.id,
    workspaceKind: workspace.workspaceKind,
    workspaceDirectory: workspace.workspaceDirectory,
    name: workspace.name,
    diffStat: workspace.diffStat,
    onArchiveStarted,
  });
  if (!supported) return null;
  return (
    <View style={styles.footer}>
      <Button
        size={size}
        variant="outline"
        onPress={archive.archive}
        disabled={!available || workspace.archivingAt != null}
        loading={workspace.archivingAt != null}
        accessibilityLabel={t("workspaceChrome.panels.repository.archivesArchiveNamed", {
          name: workspace.name,
        })}
      >
        {t("workspaceChrome.panels.repository.archivesArchive")}
      </Button>
      {!enabled ? (
        <Text style={styles.muted}>
          {t("workspaceChrome.panels.repository.archivesArchiveUnavailable")}
        </Text>
      ) : null}
    </View>
  );
}

function LegacyWorktrees({
  serverId,
  workspace,
}: {
  serverId: string;
  workspace: WorkspaceDescriptor;
}) {
  const { t } = useTranslation();
  const hydrated = useHasHydratedWorkspaces(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const keys = useWorkspaceKeys(serverId);
  if (!hydrated && keys.length === 0)
    return (
      <RepositoryMessage
        message={t(
          connected
            ? "workspaceChrome.panels.repository.loading"
            : "workspaceChrome.panels.repository.offline",
        )}
      />
    );
  return (
    <ScrollView>
      {[...keys]
        .sort((left, right) => Number(right === workspace.id) - Number(left === workspace.id))
        .map((key) => (
          <RepositoryWorkspaceRow
            key={key}
            workspaceKey={key}
            selected={workspace}
            serverId={serverId}
          />
        ))}
    </ScrollView>
  );
}

export function RepositoryWorktrees({
  serverId,
  workspace,
  nativeModel,
  nativeState,
  nativeEnabled = false,
}: {
  serverId: string;
  workspace: WorkspaceDescriptor;
  nativeModel?: GitToolsModel;
  nativeState?: GitToolsState;
  nativeEnabled?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const connected = useHostRuntimeIsConnected(serverId);
  const [archiveSelected, setArchiveSelected] = useState(false);
  const [archivesOpened, setArchivesOpened] = useState(false);
  const archiveExpandedState = useMemo(() => ({ expanded: archiveSelected }), [archiveSelected]);
  const archivesSupported = useSessionStore(
    (store) =>
      store.sessions[serverId]?.serverInfo?.features?.gitToolsWorktreeArchiveManagement === true,
  );
  const toggleArchive = useCallback(() => {
    setArchivesOpened(true);
    setArchiveSelected((value) => !value);
  }, []);
  const openArchivedWorkspace = useCallback(
    (id: string) => router.push(buildHostWorkspaceRecoveryRoute(serverId, id) as Href),
    [serverId, router],
  );
  const nativeSupported = useSessionStore(
    (store) =>
      store.sessions[serverId]?.serverInfo?.features?.gitTools === true &&
      store.sessions[serverId]?.serverInfo?.features?.gitToolsWorktreesDetails === true,
  );
  const renderWorkspace = useCallback(
    (workspaceKey: string, details: ReactNode, present: boolean, archiveAllowed: boolean) => (
      <RepositoryWorkspaceRow
        serverId={serverId}
        workspaceKey={workspaceKey}
        selected={workspace}
        details={details}
        present={present}
        archiveAllowed={archiveAllowed}
      />
    ),
    [serverId, workspace],
  );
  const loading = useMemo(
    () => <RepositoryMessage message={t("workspaceChrome.panels.repository.loading")} />,
    [t],
  );
  const newWorkspace = useCallback(
    () =>
      router.push(
        buildNewWorkspaceRoute({
          serverId,
          projectId: workspace.projectId ?? undefined,
          sourceDirectory: workspace.projectRootPath ?? workspace.workspaceDirectory,
          displayName: workspace.projectDisplayName ?? undefined,
        }) as Href,
      ),
    [router, serverId, workspace],
  );
  return (
    <View style={styles.container} testID="repository-worktrees">
      <RepositoryListHeader title={t("workspaceChrome.panels.repository.worktreesTitle")}>
        <Text style={styles.muted}>{t("workspaceChrome.panels.repository.worktreesScope")}</Text>
        <Button
          variant="outline"
          size="sm"
          style={styles.action}
          disabled={!connected}
          onPress={newWorkspace}
        >
          {t("workspaceChrome.panels.repository.newWorkspace")}
        </Button>
      </RepositoryListHeader>
      {archivesSupported ? (
        <View style={styles.controls}>
          <Button
            variant="ghost"
            size="md"
            onPress={toggleArchive}
            accessibilityState={archiveExpandedState}
          >
            {t(
              archiveSelected
                ? "workspaceChrome.panels.repository.archivesBack"
                : "workspaceChrome.panels.repository.archivesShow",
            )}
          </Button>
        </View>
      ) : null}
      {archivesSupported && archivesOpened ? (
        <RetainedPanel active={archiveSelected}>
          <Suspense fallback={loading}>
            <GitArchivedWorkspaces
              serverId={serverId}
              workspaceId={workspace.id}
              openWorkspace={openArchivedWorkspace}
            />
          </Suspense>
        </RetainedPanel>
      ) : null}
      <RetainedPanel active={!archivesSupported || !archiveSelected}>
        {nativeSupported && nativeModel && nativeState ? (
          <Suspense fallback={loading}>
            <GitRegisteredWorktrees
              serverId={serverId}
              workspaceId={workspace.id}
              model={nativeModel}
              state={nativeState}
              enabled={nativeEnabled}
              renderWorkspace={renderWorkspace}
            />
          </Suspense>
        ) : (
          <LegacyWorktrees serverId={serverId} workspace={workspace} />
        )}
      </RetainedPanel>
    </View>
  );
}
