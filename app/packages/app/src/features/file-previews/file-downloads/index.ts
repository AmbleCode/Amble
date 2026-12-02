export { transferDownload, type DownloadClient, type DownloadSink } from "./transfer";
export { prepareDesktopDownload, legacyDesktopDownload } from "./desktop";
export { saveGeneratedArchive } from "./archive-save";
export {
  getPlatformDownloadSavePort,
  installPlatformDownloadSavePort,
  type PlatformDownloadSavePort,
} from "./platform-save";
export {
  DownloadFailure,
  classifyDownloadFailure,
  redactDownloadDetail,
  type ClassifiedDownloadFailure,
} from "./failure";
