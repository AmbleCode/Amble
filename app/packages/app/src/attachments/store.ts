// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isElectronRuntime } from "@/desktop/host";
import type { AttachmentStore } from "@/attachments/types";
import { isWeb } from "@/constants/platform";

let attachmentStorePromise: Promise<AttachmentStore> | null = null;

async function createAttachmentStore(): Promise<AttachmentStore> {
  if (isWeb) {
    if (isElectronRuntime()) {
      const { createDesktopAttachmentStore } =
        await import("../desktop/attachments/desktop-attachment-store");
      const { createDesktopAttachmentBridge } =
        await import("../desktop/attachments/desktop-attachment-bridge");
      return createDesktopAttachmentStore(createDesktopAttachmentBridge());
    }

    const { createIndexedDbAttachmentStore } = await import("./web/indexeddb-attachment-store");
    return createIndexedDbAttachmentStore();
  }

  const { createNativeFileAttachmentStore } = await import("./native/native-file-attachment-store");
  return createNativeFileAttachmentStore();
}

export async function getAttachmentStore(): Promise<AttachmentStore> {
  if (!attachmentStorePromise) {
    attachmentStorePromise = createAttachmentStore();
  }
  const initialization = attachmentStorePromise;
  try {
    return await initialization;
  } catch (error) {
    // A failed load must allow the next attachment operation to try again.
    if (attachmentStorePromise === initialization) {
      attachmentStorePromise = null;
    }
    throw error;
  }
}

/** Test-only hook to inject a deterministic store implementation. */
export function __setAttachmentStoreForTests(store: AttachmentStore | null): void {
  attachmentStorePromise = store ? Promise.resolve(store) : null;
}
