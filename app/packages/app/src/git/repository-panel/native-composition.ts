import { useCallback } from "react";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useSettings } from "@/hooks/use-settings";
import { usePanelStore } from "@/stores/panel-store";
import { useIsCompactFormFactor } from "@/constants/layout";
import { openPreferredWorkspaceTarget } from "@/workspace-tabs/open-beside";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { useSessionStore } from "@/stores/session-store";
import { useNativeGitModel, useGitToolsOperations, type CommitDraft } from "@/git/native-tools";
import type { RepositoryState } from "./state";

export function useRepositoryNativeTools({
  serverId,
  workspaceId,
  state,
  workspace,
  initialDraft,
  saveDraft,
  readDraft,
}: {
  serverId: string;
  workspaceId: string;
  state: RepositoryState;
  workspace: WorkspaceDescriptor | null;
  initialDraft?: CommitDraft;
  saveDraft: (draft: CommitDraft) => void;
  readDraft: () => CommitDraft;
}) {
  const active = useRetainedPanelActive();
  const compact = useIsCompactFormFactor();
  const preferences = useSettings((value) => value.openInSidePane);
  const hostAuthorized = useSessionStore((sessionState) => {
    const permissions = sessionState.sessions[serverId]?.serverInfo?.permissions;
    return (
      !permissions ||
      (permissions.includes("workspace.read") && permissions.includes("workspace.write"))
    );
  });
  const authorized = hostAuthorized && !!workspace?.workspaceDirectory;
  const native = useNativeGitModel({
    serverId,
    workspaceId,
    cwd: workspace?.workspaceDirectory ?? "",
    initialDraft,
    initialSelection: { path: state.gitToolsPath, side: state.gitToolsSide },
    reviewActive: state.section === "changes",
    authorized,
    onDraftChange: saveDraft,
    readDraft,
  });
  const nativeEnabled =
    active &&
    native.connected &&
    native.supported &&
    native.state.load === "loaded" &&
    !native.state.pending;
  const scopeLabel = `${workspace?.projectDisplayName ?? "Repository"} · ${native.state.snapshot?.branch ?? "Detached HEAD"}`;
  const operations = useGitToolsOperations({
    model: native.model,
    state: native.state,
    active,
    enabled: nativeEnabled,
    scopeLabel,
  });
  const onOpenFile = useCallback(
    (path: string) => {
      const opened = openPreferredWorkspaceTarget({
        workspaceKey: `${serverId}:${workspaceId}`,
        target: { kind: "file", path },
        source: "explorerFiles",
        isCompact: compact,
        preferences,
      });
      if (opened && compact) usePanelStore.getState().showMobileAgent();
    },
    [serverId, workspaceId, compact, preferences],
  );
  return { native, nativeEnabled, operations, onOpenFile };
}
