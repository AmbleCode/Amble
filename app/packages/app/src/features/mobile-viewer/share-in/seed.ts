import { persistAttachmentFromFileUri } from "@/attachments/service";
import type { UserComposerAttachment } from "@/attachments/types";
import { useDraftStore } from "@/stores/draft-store";
import { buildNewWorkspaceDraftKey, generateDraftId } from "@/stores/draft-keys";
import type { SharedImage } from "./model";

/**
 * Copies the shared images into managed attachment storage and seeds an unsent new-workspace
 * draft with them and any text a new chat link carried. Nothing is sent: the person reviews the
 * draft in the normal composer.
 * Called only after the person picks a destination, so a cancelled share leaves no files behind.
 */
export async function seedShareDraft(
  images: readonly SharedImage[],
  text = "",
): Promise<{ draftId: string }> {
  const attachments: UserComposerAttachment[] = [];
  for (const image of images) {
    const metadata = await persistAttachmentFromFileUri({
      uri: image.uri,
      mimeType: image.mimeType,
      fileName: image.fileName,
    });
    attachments.push({ kind: "image", metadata });
  }
  const draftId = generateDraftId();
  useDraftStore.getState().saveDraftInput({
    draftKey: buildNewWorkspaceDraftKey(draftId),
    draft: { text, attachments },
  });
  return { draftId };
}
