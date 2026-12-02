// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useRef } from "react";
import * as Clipboard from "expo-clipboard";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useToast } from "@/contexts/toast-api-context";
import {
  resolveWorkspaceScriptLink,
  type WorkspaceScriptLinkKind,
  type WorkspaceScriptLinkTarget,
} from "@/utils/workspace-script-links";
import { useWorkspaceServiceRoutePreferencesStore } from "@/workspace-service-routes/store";
import { useAppDiagnosis } from "@/features/app-development/app-preview";
import { buildScriptFixPrompt } from "@/features/diagnostics/script-diagnostics";
import { startsWithPreview } from "./script-start";

type WorkspaceScript = WorkspaceDescriptor["scripts"][number];

export interface WorkspaceScriptLinks {
  /** The URL this host's route preference picks, or null when the script serves none. */
  selected: WorkspaceScriptLinkTarget | null;
  targets: WorkspaceScriptLinkTarget[];
}

export interface WorkspaceScriptActions {
  serverId?: string;
  start: (scriptName: string) => void;
  stop: (scriptName: string) => void;
  /** Stops the script, then starts it again once the daemon reports it stopped. */
  restart: (scriptName: string) => void;
  copyUrl: (target: WorkspaceScriptLinkTarget) => void;
  selectRoute: (kind: WorkspaceScriptLinkKind) => void;
  resolveLinks: (script: WorkspaceScript) => WorkspaceScriptLinks;
  /** Asks an agent in this workspace to fix the script from its retained output. */
  fix: (script: WorkspaceScript) => void;
  isFixPending: boolean;
  isStartPending: boolean;
  isStopPending: boolean;
}

export interface UseWorkspaceScriptActionsInput {
  client: Pick<DaemonClient, "startWorkspaceScript" | "killTerminal"> | null;
  serverId: string;
  workspaceId: string;
  scripts: WorkspaceDescriptor["scripts"];
  onScriptTerminalStarted?: (terminalId: string) => void;
  /**
   * Starts a service script together with its App Preview and returns true, or returns false to
   * decline. Only scripts that serve an app (type "service") have a preview, so only those go
   * through it; a plain script always just runs.
   */
  startServicePreview?: (scriptName: string) => boolean;
}

/**
 * Run, stop, restart and URL handling for a workspace's scripts, shared by every surface that
 * lists them.
 *
 * A restart outlives the press that asked for it — the second half waits for the daemon to
 * report the script stopped — so mount this once with the workspace screen and pass its actions to
 * each menu surface. Header placement and menu lifetime must not own pending restarts.
 */
export function useWorkspaceScriptActions({
  client,
  serverId,
  workspaceId,
  scripts,
  onScriptTerminalStarted,
  startServicePreview,
}: UseWorkspaceScriptActionsInput): WorkspaceScriptActions {
  const { t } = useTranslation();
  const toast = useToast();
  const activeConnection = useHostRuntimeSnapshot(serverId)?.activeConnection ?? null;
  const preferredRouteKind = useWorkspaceServiceRoutePreferencesStore(
    (state) => state.byServerId[serverId] ?? null,
  );
  const setPreferredRoute = useWorkspaceServiceRoutePreferencesStore(
    (state) => state.setPreferredRoute,
  );
  const pendingRestartRef = useRef<Set<string>>(new Set());
  const { send: sendFixRequest, pending: fixPending } = useAppDiagnosis({ serverId, workspaceId });
  const fix = useCallback(
    (script: WorkspaceScript) => {
      void sendFixRequest(buildScriptFixPrompt(script));
    },
    [sendFixRequest],
  );

  const startScriptMutation = useMutation({
    mutationFn: async (scriptName: string) => {
      if (!client) {
        throw new Error(t("common.errors.daemonClientUnavailable"));
      }
      const result = await client.startWorkspaceScript(workspaceId, scriptName);
      if (result.error) {
        throw new Error(result.error);
      }
      return result;
    },
    onError: (error, scriptName) => {
      toast.show(
        error instanceof Error
          ? error.message
          : t("workspace.scripts.states.startFailed", { scriptName }),
        {
          variant: "error",
        },
      );
    },
    onSuccess: (result) => {
      if (result.terminalId) {
        onScriptTerminalStarted?.(result.terminalId);
      }
    },
  });
  const startScript = startScriptMutation.mutate;
  const start = useCallback(
    (scriptName: string) => {
      if (startsWithPreview(scripts, scriptName) && startServicePreview?.(scriptName)) return;
      startScript(scriptName);
    },
    [scripts, startServicePreview, startScript],
  );

  const stopScriptMutation = useMutation({
    mutationFn: async (scriptName: string) => {
      if (!client) {
        throw new Error(t("common.errors.daemonClientUnavailable"));
      }
      const terminalId = scripts.find((s) => s.scriptName === scriptName)?.terminalId;
      if (!terminalId) {
        throw new Error(t("workspace.scripts.states.stopFailed", { scriptName }));
      }
      const result = await client.killTerminal(terminalId);
      if (!result.success) {
        throw new Error(t("workspace.scripts.states.stopFailed", { scriptName }));
      }
    },
    onError: (error, scriptName) => {
      pendingRestartRef.current.delete(scriptName);
      toast.show(
        error instanceof Error
          ? error.message
          : t("workspace.scripts.states.stopFailed", { scriptName }),
        {
          variant: "error",
        },
      );
    },
  });
  const stopScript = stopScriptMutation.mutate;

  // Restart = kill the script terminal, then start again once the daemon
  // reports the script as stopped (it tears the runtime entry down on exit).
  useEffect(() => {
    const pending = pendingRestartRef.current;
    if (pending.size === 0) return;
    for (const script of scripts) {
      if (!pending.has(script.scriptName) || script.lifecycle === "running") continue;
      pending.delete(script.scriptName);
      startScript(script.scriptName);
    }
  }, [scripts, startScript]);

  const restart = useCallback(
    (scriptName: string) => {
      pendingRestartRef.current.add(scriptName);
      stopScript(scriptName);
    },
    [stopScript],
  );

  const copyUrl = useCallback(
    (target: WorkspaceScriptLinkTarget) => {
      void Clipboard.setStringAsync(target.url);
      toast.copied(target.label);
    },
    [toast],
  );

  const selectRoute = useCallback(
    (kind: WorkspaceScriptLinkKind) => setPreferredRoute(serverId, kind),
    [serverId, setPreferredRoute],
  );

  const resolveLinks = useCallback(
    (script: WorkspaceScript): WorkspaceScriptLinks => {
      const link = resolveWorkspaceScriptLink({ script, activeConnection });
      const selected =
        link.targets.find((target) => target.kind === preferredRouteKind) ?? link.primary;
      return { selected, targets: link.targets };
    },
    [activeConnection, preferredRouteKind],
  );

  return useMemo(
    () => ({
      serverId,
      start,
      stop: stopScript,
      restart,
      copyUrl,
      selectRoute,
      resolveLinks,
      fix,
      isFixPending: fixPending || !client,
      isStartPending: startScriptMutation.isPending,
      isStopPending: stopScriptMutation.isPending,
    }),
    [
      serverId,
      start,
      stopScript,
      restart,
      copyUrl,
      selectRoute,
      resolveLinks,
      fix,
      fixPending,
      client,
      startScriptMutation.isPending,
      stopScriptMutation.isPending,
    ],
  );
}
