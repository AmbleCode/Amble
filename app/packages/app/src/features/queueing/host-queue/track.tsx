import { useCallback, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ArrowUp, Pencil, X } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { mutedIconColorMapping } from "@/components/ui/icon-button-chrome";
import { paneContentToolbarIconSize, ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { useIsCompactFormFactor } from "@/constants/layout";
import { COMPOSER_PADDING_HORIZONTAL } from "@/composer/input/toolbar-rails";
import { useHeld, type HeldMessage } from "./hold";
import { ImageStrip } from "./images";
import { imagesOf } from "./previews";

const ThemedArrowUp = withUnistyles(ArrowUp);
const ThemedPencil = withUnistyles(Pencil);
const ThemedX = withUnistyles(X);

interface HeldQueueTrackProps {
  serverId: string;
  agentId: string;
  online: boolean;
  onEdit: (messageId: string) => void;
  onSendNow: (messageId: string) => void;
  onCancel: (messageId: string) => void;
}

/** Messages still on this device, shown under the host's own queue. */
export function HeldQueueTrack(props: HeldQueueTrackProps): ReactElement | null {
  const { t } = useTranslation();
  const held = useHeld({ serverId: props.serverId, agentId: props.agentId });
  if (held.length === 0) return null;
  return (
    <View style={styles.rows} role="list" aria-label={t("heldQueue.title")}>
      {held.map((message) => (
        <HeldRow key={message.id} message={message} {...props} />
      ))}
    </View>
  );
}

function HeldRow({
  message,
  online,
  onEdit,
  onSendNow,
  onCancel,
}: HeldQueueTrackProps & { message: HeldMessage }): ReactElement {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const iconSize = paneContentToolbarIconSize(isCompact);
  const handleEdit = useCallback(() => onEdit(message.id), [onEdit, message.id]);
  const handleSendNow = useCallback(() => onSendNow(message.id), [onSendNow, message.id]);
  const handleCancel = useCallback(() => onCancel(message.id), [onCancel, message.id]);
  let status = online ? t("heldQueue.waiting") : t("heldQueue.offline");
  if (message.error) status = t("heldQueue.failed", { error: message.error });

  return (
    <View style={styles.row} role="listitem">
      <View style={styles.body}>
        <Text style={styles.status} numberOfLines={2}>
          {status}
        </Text>
        {message.text ? (
          <Text style={styles.preview} numberOfLines={2} ellipsizeMode="tail">
            {message.text}
          </Text>
        ) : null}
        <ImageStrip images={imagesOf(message.attachments)} />
        {message.attachments.length > 0 ? (
          <Text style={styles.status}>
            {t("composer.queue.attachmentCount", { count: message.attachments.length })}
          </Text>
        ) : null}
      </View>
      <ToolbarButton
        label={t("composer.queue.edit")}
        tooltipSide="top"
        compact={isCompact}
        onPress={handleEdit}
      >
        <ThemedPencil size={iconSize} uniProps={mutedIconColorMapping} />
      </ToolbarButton>
      <ToolbarButton
        label={t("composer.queue.sendNow")}
        tooltipSide="top"
        compact={isCompact}
        disabled={!online}
        onPress={handleSendNow}
      >
        <ThemedArrowUp size={iconSize} uniProps={mutedIconColorMapping} />
      </ToolbarButton>
      <ToolbarButton
        label={t("composer.queue.cancel")}
        tooltipSide="top"
        compact={isCompact}
        onPress={handleCancel}
      >
        <ThemedX size={iconSize} uniProps={mutedIconColorMapping} />
      </ToolbarButton>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  rows: { gap: theme.spacing[2] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: COMPOSER_PADDING_HORIZONTAL,
    paddingRight: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  body: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  status: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  preview: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
