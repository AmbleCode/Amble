// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createExpoAttachmentFileSystem } from "@/attachments/attachment-file-system";
import { createLocalFileAttachmentStore } from "@/attachments/local-file-attachment-store";
import { pathToFileUri } from "@/attachments/utils";

export function createNativeFileAttachmentStore() {
  return createLocalFileAttachmentStore({
    storageType: "native-file",
    baseDirectoryName: "paseo-native-attachments",
    fileSystem: createExpoAttachmentFileSystem(),
    resolvePreviewUrl: async (attachment) => pathToFileUri(attachment.storageKey),
  });
}
