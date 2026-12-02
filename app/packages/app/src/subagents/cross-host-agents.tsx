import { useCallback, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import { StyleSheet } from "react-native-unistyles";
import { useMenuContext } from "@/components/ui/menu";
import { ComposerTrackRow } from "@/composer/tracks";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { buildSettingsHostRoute } from "@/utils/host-routes";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import { clearAgentAttentionOnSelect } from "@/workspace/clear-agent-attention";
import {
  crossHostDirectoryAgents,
  crossHostDirectoryState,
  type CrossHostDirectoryState,
} from "./cross-host-model";
import { createdCrossHostAgents } from "./cross-host-children";
import { useArchiveSubagent } from "./use-archive-subagent";
import { useCloseSubagent } from "./use-close-subagent";
import { toSubagentRow } from "./select";

/** Cached directory reads keep the pill summary truthful without requesting background work. */
export function useCrossHostDirectories(serverId: string, parentAgentId: string, enabled: boolean) {
  const hosts = useHosts();
  const runtime = getHostRuntimeStore();
  useSyncExternalStore(
    (onChange) => (enabled ? runtime.subscribeAll(onChange) : () => undefined),
    () => (enabled ? runtime.getVersion() : 0),
    () => 0,
  );
  const sessions = useSessionStore((state) => state.sessions);
  const parent = sessions[serverId];
  const children = createdCrossHostAgents(
    [
      ...(parent?.agentStreamTail?.get(parentAgentId) ?? []),
      ...(parent?.agentStreamHead?.get(parentAgentId) ?? []),
    ],
    parent?.agents.get(parentAgentId)?.labels,
  );
  return enabled
    ? hosts
        .filter(
          (host) =>
            host.serverId !== serverId &&
            children.has(host.serverId) &&
            runtime.getSnapshot(host.serverId)?.connectionStatus === "online",
        )
        .map((host) => {
          const snapshot = runtime.getSnapshot(host.serverId);
          const session = sessions[host.serverId];
          const state = crossHostDirectoryState(host.serverId, session, snapshot);
          return {
            host,
            snapshot,
            session,
            state,
            parentServerId: serverId,
            parentAgentId,
            agents: crossHostDirectoryAgents(state, session, children.get(host.serverId)!),
          };
        })
    : [];
}

type CrossHostDirectory = ReturnType<typeof useCrossHostDirectories>[number];
export type RenderAgent = (input: {
  agent: Agent;
  serverId: string;
  computerLabel: string;
  disabled: boolean;
  onOpen: () => void;
  onArchive?: () => void;
  onClose?: () => void;
}) => ReactNode;

function admitsDirectoryDemand(directory: CrossHostDirectory): boolean {
  const { state, snapshot, session, host } = directory;
  const canRead = ["ready", "stale", "failed", "loading"].includes(state);
  const permissions = session?.serverInfo?.permissions;
  return Boolean(
    canRead &&
    snapshot?.connectionStatus === "online" &&
    snapshot.client === session?.client &&
    session?.serverInfo?.serverId === host.serverId &&
    permissions?.includes("workspace.read") &&
    permissions.includes("workspace.write"),
  );
}

/**
 * Remote agents share the existing list: one list of the children started by the current chat,
 * local and cross-host creations together. There is no per-computer section — a cross-host child
 * names its computer on its own row, and a remote computer with nothing to list contributes
 * nothing.
 *
 * Only the visible body mounts directory demand.
 */
export function CrossHostAgents({
  directories,
  renderAgent,
  hasLocalRows,
}: {
  directories: CrossHostDirectory[];
  renderAgent: RenderAgent;
  /** The local (host) children already listed above; a loading computer stays quiet beside them. */
  hasLocalRows: boolean;
}) {
  const { open } = useMenuContext("CrossHostAgents");
  const active = useRetainedPanelActive();
  if (!open || !active) return null;
  const hasListedRows =
    hasLocalRows || directories.some((directory) => directory.agents.length > 0);
  const hasLoading = directories.some((directory) => directory.state === "loading");
  return (
    <>
      {directories.map((directory) => (
        <CrossHostAgentHost
          key={directory.host.serverId}
          directory={directory}
          renderAgent={renderAgent}
        />
      ))}
      {hasLoading && !hasListedRows ? <CrossHostLoadingRow /> : null}
    </>
  );
}

/** One muted line when a computer is still loading and there is nothing else in the list. */
function CrossHostLoadingRow() {
  const { t } = useTranslation();
  return (
    <ComposerTrackRow>
      <Text style={styles.noticeText} testID="cross-host-loading" numberOfLines={1}>
        {t("subagents.crossHost.loading")}
      </Text>
    </ComposerTrackRow>
  );
}

/**
 * States that need the person's action. A computer in one of these states contributes a single
 * muted notice line — naming the computer — only when it has no listed rows to attribute the
 * state to. "loading" and "ready" (including a ready computer with no agents) stay silent.
 */
const ACTIONABLE_NOTICE_STATES = new Set<CrossHostDirectoryState>([
  "denied",
  "unsupported",
  "failed",
  "stale",
]);

function CrossHostAgentHost({
  directory,
  renderAgent,
}: {
  directory: CrossHostDirectory;
  renderAgent: RenderAgent;
}) {
  const { t } = useTranslation();
  const { host, snapshot, state, agents } = directory;
  const { serverId } = host;
  const runtime = getHostRuntimeStore();
  const isCurrent = useCallback(
    (id: string) => {
      const sessions = useSessionStore.getState().sessions;
      const live = sessions[serverId];
      const currentRuntime = runtime.getSnapshot(serverId);
      const parent = sessions[directory.parentServerId];
      const childIds = createdCrossHostAgents(
        [
          ...(parent?.agentStreamTail?.get(directory.parentAgentId) ?? []),
          ...(parent?.agentStreamHead?.get(directory.parentAgentId) ?? []),
        ],
        parent?.agents.get(directory.parentAgentId)?.labels,
      ).get(serverId);
      const agent = live?.agents.get(id);
      return (
        currentRuntime?.client === snapshot?.client &&
        crossHostDirectoryState(serverId, live, currentRuntime) === "ready" &&
        Boolean(childIds?.has(id) && agent && agent.serverId === serverId && !agent.archivedAt)
      );
    },
    [runtime, serverId, snapshot?.client, directory.parentServerId, directory.parentAgentId],
  );
  const archive = useArchiveSubagent({ serverId, isCurrent });
  const close = useCloseSubagent({ serverId, isCurrent });
  // Loading may precede server_info. Never request a directory before agent access is known.
  const admitted = admitsDirectoryDemand(directory);
  useEffect(() => {
    if (!admitted) return;
    return runtime.acquireDirectoryDemand(serverId);
  }, [admitted, runtime, serverId, snapshot?.client]);
  const hostLabel = hostDisplayName(host);
  const openSettings = useCallback(() => router.push(buildSettingsHostRoute(serverId)), [serverId]);
  const showNotice = agents.length === 0 && ACTIONABLE_NOTICE_STATES.has(state);
  if (agents.length === 0 && !showNotice) return null;

  return (
    <View testID={`cross-host-agents-${serverId}`}>
      {agents.map((agent) => {
        return (
          <View key={agent.id}>
            {renderAgent({
              agent,
              serverId,
              computerLabel: hostLabel,
              disabled: state !== "ready",
              onArchive: state === "ready" ? () => archive(agent.id) : undefined,
              onClose:
                state === "ready" && close.isOpen(toSubagentRow(agent))
                  ? () => close.close(toSubagentRow(agent))
                  : undefined,
              onOpen: () => {
                // A menu selection may run after native sheet dismissal. Re-read current access.
                if (!isCurrent(agent.id)) return;
                clearAgentAttentionOnSelect(serverId, agent.id);
                navigateToAgent({ serverId, agentId: agent.id });
              },
            })}
          </View>
        );
      })}
      {showNotice ? (
        <ComposerTrackRow
          testID={`cross-host-settings-${serverId}`}
          accessibilityLabel={`${t("subagents.crossHost.settingsFor", { computer: hostLabel })}: ${t(
            `subagents.crossHost.${state}`,
          )}`}
          onPress={openSettings}
        >
          <Text style={styles.noticeText} numberOfLines={2}>
            {hostLabel} — {t(`subagents.crossHost.${state}`)}
          </Text>
        </ComposerTrackRow>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  noticeText: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
