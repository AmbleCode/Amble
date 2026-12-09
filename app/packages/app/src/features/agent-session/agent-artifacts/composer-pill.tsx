import { memo, useCallback, useMemo, useState, type ReactElement } from "react";
import { Text } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { composerPillStyles } from "@/composer/pill-styles";
import { useSessionStore } from "@/stores/session-store";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { AgentArtifactsView } from "./view";
import { streamHasLinkedArtifacts } from "./sources";
import { useHostArtifacts } from "./use-host-artifacts";

/**
 * Whether this agent's chat has shared or generated artifacts.
 * Unsent draft attachments do not count.
 *
 * Subscribes to one boolean computed from the stream, so the composer track bar does not
 * re-render on every keystroke or streamed chunk. Mirrors the projection used by
 * {@link collectLinkedArtifacts}: no linked artifacts, no pill.
 */
export function useAgentArtifactsAvailable(serverId: string, agentId: string): boolean {
  const { list } = useHostArtifacts(serverId, agentId);
  const running = useSessionStore(
    (state) => state.sessions[serverId]?.agents.get(agentId)?.status === "running",
  );
  const inStream = useSessionStore((state) => {
    const session = state.sessions[serverId];
    if (!session) return false;
    const workspaceRoot =
      session.agents.get(agentId)?.cwd ?? session.agentDetails.get(agentId)?.cwd;
    return (
      streamHasLinkedArtifacts(session.agentStreamTail.get(agentId), workspaceRoot) ||
      streamHasLinkedArtifacts(session.agentStreamHead.get(agentId), workspaceRoot)
    );
  });
  // The host's record decides. A running turn may have made something it has not been asked
  // about yet, and a host without a record leaves only the loaded conversation.
  if (!list) return inStream;
  return list.artifacts.length > 0 || (running && inStream);
}

export interface AgentArtifactsPillProps {
  serverId: string;
  agentId: string;
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
}

/**
 * Composer track pill that opens {@link AgentArtifactsView} in the shared adaptive sheet.
 *
 * Self-gating: it renders nothing when {@link useAgentArtifactsAvailable} is false, so a host
 * that always mounts it never shows a pill that would open an empty view. The view only
 * collects while the sheet is open, keeping a closed pill's subscriptions to the availability
 * check alone.
 */
export const AgentArtifactsPill = memo(function AgentArtifactsPill({
  serverId,
  agentId,
  onOpenWorkspaceFile,
}: AgentArtifactsPillProps): ReactElement | null {
  const [isOpen, setIsOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const available = useAgentArtifactsAvailable(serverId, agentId);
  const handlePress = useCallback(() => setIsOpen(true), []);
  const handleClose = useCallback(() => setIsOpen(false), []);
  const handleOpenWorkspaceFile = useCallback(
    (request: WorkspaceFileOpenRequest) => {
      onOpenWorkspaceFile?.(request);
      setIsOpen(false);
    },
    [onOpenWorkspaceFile],
  );
  const handleHoverIn = useCallback(() => setIsHovered(true), []);
  const handleHoverOut = useCallback(() => setIsHovered(false), []);
  const bodyStyle = useMemo(
    () => [composerPillStyles.body, (isHovered || isOpen) && composerPillStyles.bodyActive],
    [isHovered, isOpen],
  );
  const header = useMemo(() => ({ title: "Artifacts" }), []);

  if (!available) {
    return null;
  }

  return (
    <>
      <Pressable
        testID="composer-artifacts-pill"
        accessibilityRole="button"
        accessibilityLabel="Open artifacts"
        onPress={handlePress}
        onHoverIn={handleHoverIn}
        onHoverOut={handleHoverOut}
        style={bodyStyle}
      >
        <Text style={composerPillStyles.label} numberOfLines={1}>
          Artifacts
        </Text>
      </Pressable>
      {/* Tab navigation freezes the retained chat. Unmount its portal now rather
          than leaving the sheet's delayed dismissal in a suspended subtree. */}
      {isOpen ? (
        <AdaptiveModalSheet
          visible
          onClose={handleClose}
          header={header}
          desktopMaxWidth={640}
          testID="agent-artifacts-sheet"
        >
          <AgentArtifactsView
            serverId={serverId}
            agentId={agentId}
            onOpenWorkspaceFile={onOpenWorkspaceFile ? handleOpenWorkspaceFile : undefined}
          />
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
});
