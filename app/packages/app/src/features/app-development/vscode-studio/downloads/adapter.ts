import { installBuildSaveAdapter } from "../../../mobile-viewer/client-preview/download-transfer/index";
import type { createStudioDownloadClient } from "./client";
export type StudioDownloadClient = ReturnType<typeof createStudioDownloadClient>;
/** Install for the entire Studio panel, including its disconnected state (fail closed). */
export function installStudioBuildSavePort(getClient: () => StudioDownloadClient | null) {
  return installBuildSaveAdapter((file) => {
    const client = getClient();
    if (!client) return Promise.reject(new Error("DOWNLOAD_DENIED"));
    return client.prepareBuildSave(file);
  });
}
/** Existing file-download owner can inject this same save port into its prepare callback. */
export function createStudioFileSavePort(getClient: () => StudioDownloadClient | null) {
  return (size: number, name: string) => {
    const client = getClient();
    if (!client) return Promise.reject(new Error("DOWNLOAD_DENIED"));
    return client.prepareFileSave(size, name);
  };
}
