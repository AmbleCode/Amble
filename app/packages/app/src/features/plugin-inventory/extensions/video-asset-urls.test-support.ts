import {
  createAssetUrls,
  type AssetUrls,
} from "../../../../../../extensions/video-editor/client/media";
import type { BrowserWindow } from "../../../../../../extensions/video-editor/client/dom";

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

/**
 * Asset URLs made the way the editor makes them: read in chunks from the project store and kept
 * with their Blob. Audio decoding reads only those Blobs, because the desktop content policy
 * refuses fetching a `blob:` address.
 */
export function storedAssetUrls(bytesFor: (key: string) => Uint8Array | undefined): AssetUrls {
  return createAssetUrls({
    browser: window as unknown as BrowserWindow,
    scope: { projectId: "project", workspaceId: "workspace" },
    read: async ({ key, offset, length }) => {
      const bytes = bytesFor(key);
      if (!bytes) throw new Error(`No stored media for ${key}`);
      const part = bytes.subarray(offset, offset + length);
      return {
        data: base64(part),
        offset,
        length: part.length,
        eof: offset + part.length >= bytes.length,
      };
    },
  });
}
