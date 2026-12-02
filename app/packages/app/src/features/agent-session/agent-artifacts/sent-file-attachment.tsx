import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AgentAttachment, UploadedFileAttachment } from "@getpaseo/protocol/messages";
import { AttachmentFrame, AttachmentLabel } from "@/components/attachment-pill";
import { getAgentAttachmentPillContent } from "@/attachments/attachment-pill-content";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { artifactOpenRequest, artifactOpensInTab } from "./file-tab-request";
import { AgentArtifactUploadSheet, type UploadArtifact } from "./upload-viewer";

/** The pill a sent message shows for an uploaded file, or null for any other attachment. */
export function renderSentFileAttachment({
  attachment,
  serverId,
  onOpenWorkspaceFile,
}: {
  attachment: AgentAttachment;
  serverId: string | undefined;
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
}) {
  if (attachment.type !== "uploaded_file" || !serverId) return null;
  return (
    <SentFileAttachment
      key={JSON.stringify([serverId, attachment.id, attachment.path])}
      serverId={serverId}
      attachment={attachment}
      onOpenWorkspaceFile={onOpenWorkspaceFile}
    />
  );
}

/** Sent uploads keep the same preview and authorization owners as Artifacts. */
export function SentFileAttachment({
  serverId,
  attachment,
  onOpenWorkspaceFile,
}: {
  serverId: string;
  attachment: UploadedFileAttachment;
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const artifact = useMemo<UploadArtifact>(
    () => ({
      kind: "file",
      id: attachment.id,
      label: attachment.fileName,
      mimeType: attachment.mimeType,
      path: attachment.path,
      byteSize: attachment.size,
    }),
    [attachment],
  );
  const content = getAgentAttachmentPillContent(attachment, t);
  const close = useCallback(() => setOpen(false), []);
  const openInTab = useCallback(() => {
    onOpenWorkspaceFile?.(artifactOpenRequest(artifact));
    setOpen(false);
  }, [artifact, onOpenWorkspaceFile]);
  const openPreview = useCallback(() => {
    if (onOpenWorkspaceFile && artifactOpensInTab(artifact)) openInTab();
    else setOpen(true);
  }, [artifact, onOpenWorkspaceFile, openInTab]);
  return (
    <>
      <AttachmentFrame
        onPress={openPreview}
        accessibilityLabel={`Open ${attachment.fileName}`}
        testID="user-message-file-attachment"
      >
        <AttachmentLabel icon={content.icon} title={content.title} subtitle={content.subtitle} />
      </AttachmentFrame>
      {open ? (
        <AgentArtifactUploadSheet
          serverId={serverId}
          artifact={artifact}
          onClose={close}
          onOpenInTab={onOpenWorkspaceFile ? openInTab : undefined}
        />
      ) : null}
    </>
  );
}
