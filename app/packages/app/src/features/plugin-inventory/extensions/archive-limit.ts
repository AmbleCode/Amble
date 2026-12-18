/**
 * The largest add-on download accepted. The Video editor carries its recognition and segmentation
 * models, so that nothing is fetched from a third party when it runs. The computer that installs it
 * enforces the same figures (server `addon-download/install.ts`).
 */
export const LARGEST_ADDON_ARCHIVE_BYTES = 150 * 1024 * 1024;

export function addonArchiveLimit(id: string): number {
  return id === "video-editor" ? LARGEST_ADDON_ARCHIVE_BYTES : 50 * 1024 * 1024;
}
