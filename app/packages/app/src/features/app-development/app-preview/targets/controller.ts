import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { useWorkspace } from "@/stores/session-store-hooks";
import { generateDraftId } from "@/stores/draft-keys";
import { openProjectSettings } from "@/navigation/settings-navigation";
import { previewProjectKey, resolvePreviewSets, type PreviewSet } from "./model";
import { getIsElectron } from "@/constants/platform";
import { useIsCompactFormFactor } from "@/constants/layout";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { usePreviewSets } from "./store";
import { usePreviewTargetOpener, usePreviewTargetStarter } from "./open";
import type { StartingStudioPreview } from "../starting-preview";
import { runPreviewTargets } from "./run";
import { revealPreviewTerminal } from "../terminal-placement";

export interface PreviewTargetsProps {
  serverId: string;
  workspaceId: string;
  active: boolean;
  onSelected?(): void;
  onServiceStarted?(terminalId: string): void;
  /** Hide the picker after its loading views exist, retaining the launch owner. */
  onOpening?(): void;
  onLaunchSettled?(): void;
}
export function usePreviewSetController({
  serverId,
  workspaceId,
  active,
  onSelected,
  onServiceStarted,
  onOpening,
  onLaunchSettled,
}: PreviewTargetsProps) {
  const workspace = useWorkspace(serverId, workspaceId);
  const compact = useIsCompactFormFactor();
  const client = useHostRuntimeClient(serverId);
  const local = useIsLocalDaemon(serverId);
  const canLaunchDesktop = local && getIsElectron();
  const perClientInstancesSupported = useHostFeature(serverId, "previewPerClientInstances");
  const key = previewProjectKey(serverId, workspace?.projectId ?? "");
  const saved = usePreviewSets((state) => state.byProject[key]);
  const { sets, selected } = useMemo(
    () => resolvePreviewSets(workspace?.scripts ?? [], saved),
    [saved, workspace?.scripts],
  );
  const [editing, setEditing] = useState<PreviewSet | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const generation = useRef(0);
  const busy = useRef(false);
  const open = usePreviewTargetOpener(serverId, workspaceId);
  const startView = usePreviewTargetStarter(serverId, workspaceId);
  const cancel = useCallback(() => {
    generation.current++;
    busy.current = false;
  }, []);
  useLayoutEffect(() => {
    cancel();
    setStatus("");
    setError("");
    setEditing(null);
    return cancel;
  }, [serverId, workspaceId, active, client, selected?.id, cancel]);
  const run = useCallback(
    async (targetId?: string, setId?: string) => {
      const targetSet = setId ? sets.find((set) => set.id === setId) : selected;
      if (!workspace || !client || !targetSet || !active || busy.current) return;
      busy.current = true;
      const attempt = ++generation.current;
      const isActive = () => generation.current === attempt;
      const revealTerminal = (terminalId: string) => {
        if (isActive())
          revealPreviewTerminal({
            workspaceKey: buildWorkspaceTabPersistenceKey({ serverId, workspaceId }),
            terminalId,
            isCompact: compact,
          });
      };
      setError("");
      setStatus("Preparing previews…");
      const openings = new Map<string, StartingStudioPreview>();
      try {
        // A cross-set shortcut must not change the editor's selected set mid-launch:
        // that selection change deliberately cancels the controller's pending work.
        if (targetSet.id === selected?.id) usePreviewSets.getState().save(key, targetSet);
        await runPreviewTargets({
          set: targetSet,
          targetId,
          client,
          workspaceId,
          scripts: workspace.scripts,
          isActive,
          onStatus: setStatus,
          onServiceStarted,
          onServiceTerminalAvailable: revealTerminal,
          multipleViewers: Platform.OS === "web",
          canLaunchDesktop,
          perClientInstancesSupported,
          onStarting: (target, script, focus) => {
            const opening = startView(
              { ...target, id: `${targetSet.id}:${target.id}` },
              script,
              focus,
            );
            if (opening) openings.set(target.id, opening);
            if (opening && focus) onOpening?.();
          },
          open: (target, script, focus) =>
            open(
              { ...target, id: `${targetSet.id}:${target.id}` },
              script,
              focus,
              openings.get(target.id),
            ),
        });
        if (isActive()) onSelected?.();
      } catch (cause) {
        if (isActive()) {
          const message = cause instanceof Error ? cause.message : "";
          setError(
            message.startsWith("PREVIEW_CONFIG_INVALID:")
              ? "PREVIEW_CONFIG_INVALID · Choose an available service or desktop command for every view. Desktop apps run on their host computer."
              : "PREVIEW_START_FAILED · The previews could not open. Check Start commands and the host connection, then retry.",
          );
        }
      } finally {
        for (const opening of openings.values()) opening.dispose();
        if (isActive()) {
          busy.current = false;
          setStatus("");
          onLaunchSettled?.();
        }
      }
    },
    [
      workspace,
      client,
      selected,
      sets,
      active,
      key,
      workspaceId,
      serverId,
      compact,
      onServiceStarted,
      open,
      startView,
      onOpening,
      onLaunchSettled,
      onSelected,
      canLaunchDesktop,
      perClientInstancesSupported,
    ],
  );
  const save = useCallback(
    (set: PreviewSet) => {
      usePreviewSets.getState().save(key, set);
      setEditing(null);
    },
    [key],
  );
  const cancelEdit = useCallback(() => setEditing(null), []);
  const selectSet = useCallback((id: string) => usePreviewSets.getState().select(key, id), [key]);
  const edit = useCallback(() => setEditing(selected), [selected]);
  const create = useCallback(() => {
    if (!selected) return;
    if (!saved?.sets.length) usePreviewSets.getState().save(key, selected);
    setEditing({ ...selected, id: generateDraftId(), name: "New preview set" });
  }, [selected, saved, key]);
  const runSet = useCallback(() => {
    void run();
  }, [run]);
  const selectTarget = useCallback(
    (id: string) => {
      void run(id);
    },
    [run],
  );
  const selectConfiguredTarget = useCallback(
    (setId: string, targetId: string) => {
      void run(targetId, setId);
    },
    [run],
  );
  const cancelLaunch = useCallback(() => {
    cancel();
    setStatus("");
    onLaunchSettled?.();
  }, [cancel, onLaunchSettled]);
  const commands = useCallback(() => {
    if (!workspace?.projectId) return;
    onSelected?.();
    openProjectSettings(serverId, workspace.projectId);
  }, [workspace, serverId, onSelected]);
  return {
    workspace,
    client,
    canLaunchDesktop,
    sets,
    selected,
    editing,
    status,
    error,
    save,
    cancelEdit,
    selectSet,
    edit,
    create,
    runSet,
    selectTarget,
    selectConfiguredTarget,
    cancelLaunch,
    commands,
  };
}
