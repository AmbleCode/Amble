import type { DownloadSink } from "../transfer";

export interface PlatformDownloadSavePort {
  prepare(size: number, name: string): Promise<DownloadSink>;
}
let current: (() => PlatformDownloadSavePort) | undefined;
/** Capture a platform/selection owner once at transfer start. */
export const getPlatformDownloadSavePort = () => current?.();
export function installPlatformDownloadSavePort(factory: () => PlatformDownloadSavePort) {
  if (current) throw new Error("DOWNLOAD_SAVE_FAILED");
  current = factory;
  return () => {
    if (current === factory) current = undefined;
  };
}
