import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { UploadedFileAttachment } from "@getpaseo/protocol/messages";
import { AttachmentFrame, AttachmentLabel } from "@/components/attachment-pill";
import { getAgentAttachmentPillContent } from "@/attachments/attachment-pill-content";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { artifactOpenRequest, artifactOpensInTab } from "./file-tab-request";
import { AgentArtifactUploadSheet, type UploadArtifact } from "./upload-viewer";

/** Sent uploads keep the same preview and authorization owners as Artifacts. */
export function useSentUploadViewer({
  serverId,
  onOpenWorkspaceFile,
}: {
  serverId: string | undefined;
  onOpenWorkspaceFile?: (request: WorkspaceFileOpenRequest) => void;
}) {
  // Keyed by host and upload, so a sheet never carries over to another computer or file.
  const [viewed, setViewed] = useState<{ serverId: string; artifact: UploadArtifact } | null>(null);
  const close = useCallback(() => setViewed(null), []);
  const openArtifactInTab = useCallback(
    (artifact: UploadArtifact) => {
      onOpenWorkspaceFile?.(artifactOpenRequest(artifact));
      setViewed(null);
    },
    [onOpenWorkspaceFile],
  );
  const open = useCallback(
    (attachment: UploadedFileAttachment) => {
      if (!serverId) return;
      const artifact: UploadArtifact = {
        kind: "file",
        id: attachment.id,
        label: attachment.fileName,
        mimeType: attachment.mimeType,
        path: attachment.path,
        byteSize: attachment.size,
      };
      if (onOpenWorkspaceFile && artifactOpensInTab(artifact)) openArtifactInTab(artifact);
      else setViewed({ serverId, artifact });
    },
    [onOpenWorkspaceFile, openArtifactInTab, serverId],
  );
  const openViewedInTab = useCallback(() => {
    if (viewed) openArtifactInTab(viewed.artifact);
  }, [openArtifactInTab, viewed]);
  const sheet =
    viewed && viewed.serverId === serverId ? (
      <AgentArtifactUploadSheet
        key={JSON.stringify([viewed.serverId, viewed.artifact.id, viewed.artifact.path])}
        serverId={viewed.serverId}
        artifact={viewed.artifact}
        onClose={close}
        onOpenInTab={onOpenWorkspaceFile ? openViewedInTab : undefined}
      />
    ) : null;
  return { open, sheet };
}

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
  const { open, sheet } = useSentUploadViewer({ serverId, onOpenWorkspaceFile });
  const content = getAgentAttachmentPillContent(attachment, t);
  const openPreview = useCallback(() => open(attachment), [attachment, open]);
  return (
    <>
      <AttachmentFrame
        onPress={openPreview}
        accessibilityLabel={`Open ${attachment.fileName}`}
        testID="user-message-file-attachment"
      >
        <AttachmentLabel icon={content.icon} title={content.title} subtitle={content.subtitle} />
      </AttachmentFrame>
      {sheet}
    </>
  );
}
