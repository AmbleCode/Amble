import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { AdaptiveRenameModal } from "@/components/rename-modal";
import { exportChat } from "@/features/conversations/chat-export/export-chat";
import { useToast } from "@/contexts/toast-context";
import { useConfirmedAgentArchive } from "@/features/agent-session/agent-archive";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { buildProviderCommand } from "@/utils/provider-command-templates";
import type { ActivityItem } from "./model";

export type ActivityAgentAction =
  | "copy-resume-command"
  | "copy-agent-id"
  | "rename"
  | "export-chat"
  | "reload"
  | "archive"
  | "mark-unread";
type Target = Pick<ActivityItem, "serverId" | "agentId">;
type RenameTarget = Target & { title: string };

function readAgent(target: Target) {
  const session = useSessionStore.getState().sessions[target.serverId];
  return session?.agents.get(target.agentId) ?? session?.agentDetails.get(target.agentId);
}

/** One action owner per collection; rows add no session-store subscriptions. */
export function useActivityAgentActions() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const confirmArchive = useConfirmedAgentArchive();
  const [renaming, setRenaming] = useState<RenameTarget | null>(null);
  const pendingReloads = useRef(new Set<string>());

  const requireClient = useCallback(
    (target: Target) => {
      const snapshot = getHostRuntimeStore().getSnapshot(target.serverId);
      const agent = readAgent(target);
      if (
        snapshot?.connectionStatus !== "online" ||
        !snapshot.client ||
        !agent ||
        agent.archivedAt
      ) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      return snapshot.client;
    },
    [t],
  );

  const copy = useCallback(
    async (target: Target, resume: boolean) => {
      let value = target.agentId;
      if (resume) {
        const agent = readAgent(target);
        const sessionId = agent?.runtimeInfo?.sessionId ?? agent?.persistence?.sessionId;
        if (!agent || !sessionId) {
          toast.error(t("workspace.tabs.toasts.resumeIdUnavailable"));
          return;
        }
        const command = buildProviderCommand({ provider: agent.provider, id: "resume", sessionId });
        if (!command) {
          toast.error(t("workspace.tabs.toasts.resumeCommandUnavailable"));
          return;
        }
        value = command;
      }
      try {
        await Clipboard.setStringAsync(value);
        toast.copied(
          t(
            resume
              ? "workspace.tabs.toasts.resumeCommandCopiedLabel"
              : "workspace.tabs.toasts.agentIdCopiedLabel",
          ),
        );
      } catch {
        toast.error(t("workspace.tabs.toasts.copyFailed"));
      }
    },
    [t, toast],
  );

  const reload = useCallback(
    async (target: Target) => {
      const key = JSON.stringify([target.serverId, target.agentId]);
      if (pendingReloads.current.has(key)) return;
      pendingReloads.current.add(key);
      try {
        const client = requireClient(target);
        toast.show(t("workspace.tabs.toasts.reloadingAgent"), { durationMs: null });
        await client.refreshAgent(target.agentId);
        const currentCursor = useSessionStore
          .getState()
          .sessions[target.serverId]?.agentTimelineCursor.get(target.agentId);
        await getHostRuntimeStore().fetchAgentTimeline(target.serverId, target.agentId, {
          direction: "tail",
          projection: "projected",
          ...(currentCursor
            ? { cursor: { epoch: currentCursor.epoch, seq: currentCursor.endSeq } }
            : {}),
        });
        toast.show(t("workspace.tabs.toasts.reloadedAgent"), { variant: "success" });
      } catch {
        toast.error(t("workspace.tabs.toasts.failedToReloadAgent"));
      } finally {
        pendingReloads.current.delete(key);
      }
    },
    [requireClient, t, toast],
  );

  const markUnread = useCallback(
    async (target: Target) => {
      try {
        const client = requireClient(target);
        await client.markAgentUnread(target.agentId);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to mark agent as unread");
      }
    },
    [requireClient, toast],
  );

  const onAction = useCallback(
    (item: ActivityItem, action: ActivityAgentAction) => {
      // Capture the exact computer and agent; later selection changes cannot retarget an action.
      const target = { serverId: item.serverId, agentId: item.agentId };
      if (action === "copy-agent-id" || action === "copy-resume-command") {
        void copy(target, action === "copy-resume-command");
      } else if (action === "export-chat") {
        void exportChat(target.agentId, target.serverId);
      } else if (action === "reload") {
        void reload(target);
      } else if (action === "rename") {
        setRenaming({ ...target, title: readAgent(target)?.title ?? item.title ?? "" });
      } else if (action === "mark-unread") {
        void markUnread(target);
      } else {
        void confirmArchive(target);
      }
    },
    [confirmArchive, copy, markUnread, reload],
  );

  const closeRename = useCallback(() => setRenaming(null), []);
  const submitRename = useCallback(
    async (value: string) => {
      if (!renaming) return;
      await requireClient(renaming).updateAgent(renaming.agentId, { name: value.trim() });
      void queryClient.invalidateQueries({ queryKey: ["sidebarAgentsList", renaming.serverId] });
      void queryClient.invalidateQueries({ queryKey: ["allAgents", renaming.serverId] });
    },
    [queryClient, renaming, requireClient],
  );

  const renameModal = (
    <AdaptiveRenameModal
      visible={renaming !== null}
      title={t("workspace.tabs.menu.renameAgent")}
      initialValue={renaming?.title ?? ""}
      submitLabel={t("workspace.tabs.menu.rename")}
      maxLength={200}
      onClose={closeRename}
      onSubmit={submitRename}
      testID="activity-agent-rename"
    />
  );
  return { onAction, renameModal };
}
