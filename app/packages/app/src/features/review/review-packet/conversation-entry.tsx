import { Text, View } from "react-native";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getHostRuntimeStore, useHostRuntimeConnectionStatus } from "@/runtime/host-runtime";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import { reviewEntryState } from "./entry-state";
import { sameReviewConversation, useWorkspaceReviewEntry } from "./workspace-entry";
import { styles } from "./styles";

/** Opens the workspace's existing review sheet without treating an idle turn as success. */
export function ConversationReviewEntry({
  serverId,
  workspaceId,
  agentId,
  cwd,
  focused,
  synchronized,
}: {
  serverId: string;
  workspaceId: string;
  agentId: string;
  cwd: string;
  focused: boolean;
  synchronized: boolean;
}) {
  const { t } = useTranslation();
  const entry = useWorkspaceReviewEntry();
  const active = useRetainedPanelActive();
  const compact = useIsCompactFormFactor();
  const connected = useHostRuntimeConnectionStatus(serverId) === "online";
  const target = useMemo(
    () => ({ serverId, workspaceId, agentId }),
    [serverId, workspaceId, agentId],
  );
  const matchesScope = active && focused && sameReviewConversation(entry?.target ?? null, target);
  const state = useSessionStore((store) => {
    const session = store.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId) ?? null;
    return reviewEntryState({
      agent,
      canReview: session?.serverInfo?.permissions?.includes("workspace.write") === true,
      matchesScope:
        matchesScope &&
        Boolean(
          agent && (agent.workspaceId ? agent.workspaceId === workspaceId : agent.cwd === cwd),
        ),
      turnActive: selectAgentTurnPresentation(session, agentId).isActive,
      connected,
      synchronized,
    });
  });
  const open = useCallback(() => {
    const session = useSessionStore.getState().sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId) ?? null;
    // Recheck the canonical submission/permission state when the action is taken.
    if (
      reviewEntryState({
        agent,
        canReview: session?.serverInfo?.permissions?.includes("workspace.write") === true,
        matchesScope:
          matchesScope &&
          Boolean(
            agent && (agent.workspaceId ? agent.workspaceId === workspaceId : agent.cwd === cwd),
          ),
        turnActive: selectAgentTurnPresentation(session, agentId).isActive,
        connected: getHostRuntimeStore().getSnapshot(serverId)?.connectionStatus === "online",
        synchronized,
      }) === "ready"
    )
      entry?.open(target);
  }, [serverId, workspaceId, agentId, cwd, matchesScope, synchronized, entry, target]);
  if (state === "hidden") return null;
  return (
    <View style={styles.entry} testID="conversation-review-entry">
      <Button
        size={compact ? "md" : "sm"}
        variant="outline"
        disabled={state !== "ready"}
        onPress={open}
      >
        {t("reviewPacket.reviewResult", { defaultValue: "Review result" })}
      </Button>
      {state !== "ready" ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {state === "offline"
            ? t("reviewPacket.reviewOffline", {
                defaultValue: "Reconnect this computer to review the result.",
              })
            : t("reviewPacket.reviewUpdating", {
                defaultValue:
                  "Conversation is updating. Review will be available when it finishes.",
              })}
        </Text>
      ) : null}
    </View>
  );
}
