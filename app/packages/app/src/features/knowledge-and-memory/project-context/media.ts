import type { UserComposerAttachment, WorkspaceComposerAttachment } from "@/attachments/types";
import type { StreamItem } from "@/types/stream";
import { collectLinkedArtifacts } from "@/features/agent-session/agent-artifacts";
import type { ReviewScreenshot } from "@/features/review/review-packet";
export function collectReviewScreenshots(input: {
  draftAttachments: readonly UserComposerAttachment[];
  streamItems: readonly StreamItem[];
  annotations: readonly WorkspaceComposerAttachment[];
  cwd: string;
}): ReviewScreenshot[] {
  const images: ReviewScreenshot[] = [];
  for (const attachment of input.draftAttachments)
    if (attachment.kind === "image")
      images.push({
        id: attachment.metadata.id,
        label: attachment.metadata.fileName || "Screenshot",
        metadata: attachment.metadata,
        capturedAt: attachment.metadata.createdAt,
      });
  images.push(...(collectLinkedArtifacts(input.streamItems, input.cwd).screenshots ?? []));
  for (const attachment of input.annotations)
    if (attachment.kind === "browser_element" && attachment.attachment.screenshot) {
      const metadata = attachment.attachment.screenshot;
      images.push({
        id: metadata.id,
        label: "Preview annotation",
        metadata,
        capturedAt: metadata.createdAt,
        annotation: attachment.attachment.comment?.slice(0, 8000),
      });
    }
  return [...new Map(images.map((image) => [image.id, image])).values()].slice(0, 40);
}
