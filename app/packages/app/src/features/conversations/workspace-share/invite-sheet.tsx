import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SharePanel } from "./share-panel";

export interface InviteSheetProps {
  serverId: string;
  agentId: string;
  onClose: () => void;
  hostName?: string;
  onOpenContent?: () => void;
}

/**
 * Share as a dialog: a bottom sheet on a phone, a centred dialog elsewhere. The header strip
 * carries the title and subtitle, so the panel inside draws none of its own.
 */
export function InviteSheet({
  serverId,
  agentId,
  onClose,
  hostName,
  onOpenContent,
}: InviteSheetProps) {
  const { t } = useTranslation();
  const header = useMemo(
    () => ({ title: t("sharedChat.title"), subtitle: t("sharedChat.panelSubtitle") }),
    [t],
  );
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={440}
      testID="shared-chat-invite-sheet"
    >
      <SharePanel
        serverId={serverId}
        agentId={agentId}
        hostName={hostName}
        onOpenContent={onOpenContent}
      />
    </AdaptiveModalSheet>
  );
}
