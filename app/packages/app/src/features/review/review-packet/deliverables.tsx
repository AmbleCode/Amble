import { useTranslation } from "react-i18next";
import Paperclip from "lucide-react-native/icons/paperclip";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ReviewSection } from "./section";
import {
  AgentArtifactsView,
  useAgentArtifactsAvailable,
} from "@/features/agent-session/agent-artifacts";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import type { ReviewConversationTarget } from "./workspace-entry";

export function ReviewDeliverables({
  target,
  disabled,
  onOpenFile,
}: {
  target: ReviewConversationTarget;
  disabled: boolean;
  onOpenFile?: (request: WorkspaceFileOpenRequest) => void;
}) {
  const { t } = useTranslation();
  const available = useAgentArtifactsAvailable(target.serverId, target.agentId);
  const compact = useIsCompactFormFactor();
  if (!available) return null;
  return (
    <ReviewSection
      title={t("reviewPacket.conversationFiles", { defaultValue: "Conversation files" })}
      summary={t("reviewPacket.showFiles", { defaultValue: "View conversation files" })}
      toggleLabel={t("reviewPacket.showFiles", { defaultValue: "View conversation files" })}
      testID="review-section-deliverables"
      toggleTestID="review-packet-deliverables"
      icon={Paperclip}
      visible={!disabled}
      disabled={disabled}
      size={compact ? "md" : "sm"}
    >
      {(expanded) =>
        expanded && !disabled ? (
          <AgentArtifactsView
            serverId={target.serverId}
            agentId={target.agentId}
            onOpenWorkspaceFile={onOpenFile}
          />
        ) : null
      }
    </ReviewSection>
  );
}
