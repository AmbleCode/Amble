import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ReviewDeliverables } from "./deliverables";
import type { ReviewPacketSheetProps } from "./sheet";
import { styles } from "./styles";

export function ReviewResultActions({
  onReviewChanges,
  onTryApp,
  size,
  disabled,
}: Pick<ReviewPacketSheetProps, "onReviewChanges" | "onTryApp"> & {
  size: "sm" | "md";
  disabled: boolean;
}) {
  const { t } = useTranslation();
  if (!onReviewChanges && !onTryApp) return null;
  return (
    <View style={styles.section}>
      <View style={styles.actions}>
        {onReviewChanges ? (
          <Button
            size={size}
            variant="outline"
            disabled={disabled}
            onPress={onReviewChanges}
            testID="review-packet-changes"
          >
            {t("reviewPacket.changes", { defaultValue: "Changes" })}
          </Button>
        ) : null}
        {onTryApp ? (
          <Button
            size={size}
            variant="outline"
            disabled={disabled}
            onPress={onTryApp}
            testID="review-packet-try"
          >
            {t("reviewPacket.tryApp", { defaultValue: "Try app" })}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

export function ReviewConversationFiles({
  conversation,
  scope,
  visible,
  onOpenReviewFile,
  disabled,
}: Pick<ReviewPacketSheetProps, "conversation" | "scope" | "visible" | "onOpenReviewFile"> & {
  disabled: boolean;
}) {
  if (
    !visible ||
    !conversation ||
    conversation.serverId !== scope.serverId ||
    conversation.workspaceId !== scope.workspaceId
  )
    return null;
  return (
    <ReviewDeliverables
      key={conversation.agentId}
      target={conversation}
      disabled={disabled}
      onOpenFile={onOpenReviewFile}
    />
  );
}
