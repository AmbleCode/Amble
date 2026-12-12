import { useCallback, type ReactNode } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import type { ComposerAttachment } from "@/attachments/types";
import { AttachmentFrame, AttachmentThumbnail } from "@/components/attachment-pill";
import type { QueuedComposerMessage } from "@/composer/actions";
import { QueueActionButtons } from "@/composer/queue-actions";
import { PendingQueue } from "@/features/queueing/shared-queue";

type ImageAttachment = Extract<ComposerAttachment, { kind: "image" }>;

function QueuedImage({
  attachment,
  label,
  onOpen,
}: {
  attachment: ImageAttachment;
  label: string;
  onOpen: (attachment: ComposerAttachment) => void;
}) {
  const open = useCallback(() => onOpen(attachment), [attachment, onOpen]);
  return (
    <AttachmentFrame testID="queued-message-image" onPress={open} accessibilityLabel={label}>
      <AttachmentThumbnail metadata={attachment.metadata} />
    </AttachmentFrame>
  );
}

/**
 * A queued message's images, drawn like a sent message's. Without images this
 * returns nothing so the row keeps its attachment count.
 */
function renderQueuedImages(
  attachments: readonly ComposerAttachment[],
  openImageLabel: string,
  onOpen: (attachment: ComposerAttachment) => void,
): ReactNode {
  const images = attachments.filter((attachment) => attachment.kind === "image");
  if (images.length === 0) return undefined;
  const others = attachments.length - images.length;
  return (
    <>
      {images.map((attachment) => (
        <QueuedImage
          key={attachment.metadata.id}
          attachment={attachment}
          label={openImageLabel}
          onOpen={onOpen}
        />
      ))}
      {others > 0 ? (
        <Text style={styles.others}>
          {others} other attachment{others === 1 ? "" : "s"}
        </Text>
      ) : null}
    </>
  );
}

/** Queued messages from this device and from the person's other devices share one list. */
export function ComposerQueueTrack({
  serverId,
  agentId,
  queuedMessages,
  onEdit,
  onEditShared,
  onSendNow,
  onMove,
  onOpenAttachment,
  editLabel,
  sendNowLabel,
  openImageLabel,
}: {
  serverId: string;
  agentId: string;
  queuedMessages: readonly QueuedComposerMessage[];
  onEdit: (id: string) => void;
  onEditShared: (entry: SharedQueueEntry) => void;
  onSendNow: (id: string) => Promise<void>;
  onMove: (id: string, offset: -1 | 1) => void;
  onOpenAttachment: (attachment: ComposerAttachment) => void;
  editLabel: string;
  sendNowLabel: string;
  openImageLabel: string;
}) {
  return (
    <PendingQueue
      serverId={serverId}
      agentId={agentId}
      local={queuedMessages}
      renderLocalActions={(item) => (
        <QueueActionButtons
          onEdit={() => onEdit(item.id)}
          onSendNow={() => void onSendNow(item.id)}
          editLabel={editLabel}
          sendNowLabel={sendNowLabel}
        />
      )}
      renderLocalAttachments={(item) =>
        renderQueuedImages(item.attachments, openImageLabel, onOpenAttachment)
      }
      onEditShared={onEditShared}
      onMoveLocal={onMove}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  others: {
    alignSelf: "center",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
