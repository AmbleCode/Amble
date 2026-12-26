// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { getAgentAttachmentPillContent } from "@/attachments/attachment-pill-content";
import { isChatHistoryAttachment, type ChatHistoryOpenRequest } from "@/chat-history/model";
import { AttachmentLightbox, type ImageLightboxSource } from "@/components/attachment-lightbox";
import { useSentUploadViewer } from "@/features/agent-session/agent-artifacts";
import { SentAttachmentSheet } from "@/features/conversations/attachment-reader/sent-attachment-reader";
import { getSentWorkspaceFileSubtitle } from "@/attachments/workspace-file";
import { useDaemonUploadedImages } from "@/attachments/use-daemon-uploaded-image";
import { CompactAttachments, type AttachmentEntry } from "@/components/compact-attachments";
import { contentEntry, fileKind, imageEntry } from "@/components/compact-attachments/entries";
import type {
  DaemonUploadedImageAttachment,
  UserMessageImageAttachment,
  UserMessageInlineImageAttachment,
} from "@/types/stream";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";

function isDaemonUpload(image: UserMessageImageAttachment): image is DaemonUploadedImageAttachment {
  return image.storageType === "daemon-upload";
}

/** A sent message's images and attachments: see `CompactAttachments`. */
export function CompactMessageAttachments({
  images,
  inlineImages,
  attachments,
  client,
  serverId,
  chatHistoryMessageKey,
  onOpenChatHistory,
  onOpenWorkspaceFile,
  availableWidth,
}: {
  images: readonly UserMessageImageAttachment[];
  /** The host's copy of pictures this device does not hold. */
  inlineImages: readonly UserMessageInlineImageAttachment[];
  attachments: readonly AgentAttachment[];
  chatHistoryMessageKey?: string;
  onOpenChatHistory?: (request: ChatHistoryOpenRequest) => void;
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
  client?: DaemonClient | null;
  serverId?: string;
  /** The room the line has inside the message's bubble; null until it is measured. */
  availableWidth: number | null;
}) {
  const { t } = useTranslation();
  const uploads = useMemo(() => images.filter(isDaemonUpload), [images]);
  const downloaded = useDaemonUploadedImages({ images: uploads, client, serverId });
  const [viewedSource, setViewedSource] = useState<ImageLightboxSource | null>(null);
  const closeViewer = useCallback(() => setViewedSource(null), []);
  const [read, setRead] = useState<AgentAttachment | null>(null);
  const closeReader = useCallback(() => setRead(null), []);
  const upload = useSentUploadViewer({ serverId, onOpenWorkspaceFile });
  const openUpload = upload.open;
  const entries = useMemo(() => {
    const downloadedById = new Map(uploads.map((item, i) => [item.id, downloaded[i]]));
    const openLabel = t("composer.attachments.openImage");
    const untitled = t("composer.attachments.untitledImage");
    const imageEntries = images.map((image): AttachmentEntry => {
      const metadata = isDaemonUpload(image) ? (downloadedById.get(image.id) ?? null) : image;
      return imageEntry({
        key: `image:${image.id}`,
        metadata,
        fileName: image.fileName,
        mimeType: image.mimeType,
        untitled,
        open: metadata ? { type: "image", metadata } : null,
        openLabel,
        onRemove: null,
        removeLabel: "",
      });
    });
    const hostEntries = inlineImages.map((image): AttachmentEntry => {
      const uri = `data:${image.mimeType};base64,${image.data}`;
      return {
        key: `inline-image:${image.id}`,
        lead: { type: "image-uri", uri },
        title: untitled,
        type: image.mimeType.split("/")[1]?.toUpperCase() ?? "",
        kind: { type: "image" },
        open: { type: "call", run: () => setViewedSource({ type: "uri", uri }) },
        openLabel,
        onRemove: null,
        removeLabel: "",
      };
    });
    const attachmentEntries = attachments.map((attachment, index): AttachmentEntry => {
      const entry = sentAttachmentEntry(attachment, index, t);
      if (isChatHistoryAttachment(attachment) && chatHistoryMessageKey && onOpenChatHistory) {
        return {
          ...entry,
          open: {
            type: "call",
            run: () => onOpenChatHistory({ messageKey: chatHistoryMessageKey, attachment }),
          },
          openLabel: t("chatHistory.open"),
          testID: "user-message-chat-history-attachment",
        };
      }
      if (attachment.type === "uploaded_file" && serverId) {
        return {
          ...entry,
          open: { type: "call", run: () => openUpload(attachment) },
          openLabel: `Open ${attachment.fileName}`,
          testID: "user-message-file-attachment",
        };
      }
      return {
        ...entry,
        open: { type: "call", run: () => setRead(attachment) },
        openLabel: t("attachmentReader.open", { title: entry.title }),
        testID: "user-message-attachment-reader",
      };
    });
    return [...imageEntries, ...hostEntries, ...attachmentEntries];
  }, [
    attachments,
    chatHistoryMessageKey,
    downloaded,
    images,
    inlineImages,
    onOpenChatHistory,
    openUpload,
    serverId,
    t,
    uploads,
  ]);
  return (
    <>
      <CompactAttachments entries={entries} availableWidth={availableWidth} />
      <AttachmentLightbox source={viewedSource} onClose={closeViewer} />
      {read ? <SentAttachmentSheet attachment={read} onClose={closeReader} /> : null}
      {upload.sheet}
    </>
  );
}

function sentAttachmentEntry(
  attachment: AgentAttachment,
  index: number,
  t: TFunction,
): AttachmentEntry {
  const pill = getAgentAttachmentPillContent(attachment, t);
  const key = `${attachment.type}:${"number" in attachment ? attachment.number : index}`;
  const closed = { open: null, openLabel: pill.title, onRemove: null, removeLabel: "" };
  // A workspace file reads as it did in the draft: its type, with its path for the list.
  const path = attachment.type === "text" ? getSentWorkspaceFileSubtitle(attachment) : null;
  if (path) {
    const kind = fileKind(pill.title);
    const type = kind.type === "file" ? kind.fileType : "";
    return contentEntry({ key, content: { ...pill, subtitle: path }, type, kind, ...closed });
  }
  if (attachment.type === "text") {
    const type = attachment.externalResource?.identifier.trim();
    return contentEntry({ key, content: pill, type, ...closed });
  }
  const kind =
    attachment.type === "uploaded_file"
      ? fileKind(pill.title, pill.subtitle)
      : { type: "other" as const, name: pill.title };
  return contentEntry({ key, content: pill, kind, ...closed });
}
