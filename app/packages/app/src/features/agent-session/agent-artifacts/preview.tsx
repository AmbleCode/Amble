import { useMemo } from "react";
import { AttachmentLightbox } from "@/components/attachment-lightbox";
import type { AgentArtifactItem } from "./projection";
import { AgentArtifactUploadSheet } from "./upload-viewer";

/** Single selection adapter; the existing readers retain authorization and download ownership. */
export function AgentArtifactPreview({
  serverId,
  artifact,
  onClose,
}: {
  serverId: string;
  artifact: AgentArtifactItem;
  onClose: () => void;
}) {
  const source = useMemo(() => {
    if (artifact.kind !== "screenshot") return null;
    if (artifact.dataUri) return { type: "uri" as const, uri: artifact.dataUri };
    if (artifact.metadata) return { type: "attachment" as const, metadata: artifact.metadata };
    return null;
  }, [artifact]);
  if (artifact.kind !== "screenshot") {
    return <AgentArtifactUploadSheet serverId={serverId} artifact={artifact} onClose={onClose} />;
  }
  return <AttachmentLightbox source={source} onClose={onClose} />;
}
