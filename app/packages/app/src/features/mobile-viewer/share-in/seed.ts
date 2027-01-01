import { holdSavedAttachments, persistAttachmentFromFileUri } from "@/attachments/service";
import { selectedNativeFile } from "@/attachments/native/selected-file";
import { uploadFileAttachments, type ComposerSendClient } from "@/composer/actions";
import type { UserComposerAttachment } from "@/attachments/types";
import { useDraftStore } from "@/stores/draft-store";
import { buildNewWorkspaceDraftKey, generateDraftId } from "@/stores/draft-keys";
import type { SharedSelection } from "./model";

type ShareUploadClient = Pick<ComposerSendClient, "uploadFile">;

/**
 * Copies the shared images into managed attachment storage, uploads shared documents to the
 * chosen computer, and seeds an unsent new-workspace draft with them and any shared text. Nothing
 * is sent: the person reviews the draft in the normal composer.
 * Called only after the person picks a destination, so a cancelled share leaves no files behind.
 */
export async function seedShareDraft(
  selection: SharedSelection,
  text = "",
  client: ShareUploadClient | null = null,
): Promise<{ draftId: string }> {
  // Held until the draft references them: a draft change during a document upload would collect them.
  return holdSavedAttachments(async () => {
    const attachments: UserComposerAttachment[] = [];
    for (const image of selection.images) {
      const metadata = await persistAttachmentFromFileUri({
        uri: image.uri,
        mimeType: image.mimeType,
        fileName: image.fileName,
      });
      attachments.push({ kind: "image", metadata });
    }
    if (selection.documents.length > 0) {
      if (!client) throw new Error("SHARE_IN_OFFLINE");
      const files = selection.documents.map((document, index) =>
        selectedNativeFile(
          document.uri,
          document.fileName || `shared-file-${index + 1}`,
          document.mimeType,
        ),
      );
      const uploaded = await uploadFileAttachments({ client, files });
      attachments.push(...uploaded);
    }
    const draftId = generateDraftId();
    useDraftStore.getState().saveDraftInput({
      draftKey: buildNewWorkspaceDraftKey(draftId),
      draft: { text, attachments },
    });
    return { draftId };
  });
}
