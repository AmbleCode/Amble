export const APPLE_MAX_BYTES = 16 * 1024 * 1024;
export const APPLE_MAX_EXPANDED_BYTES = 32 * 1024 * 1024;
export const APPLE_MAX_TEXT = 1_000_000;
export class ApplePreviewError extends Error {
  constructor(
    public readonly code:
      | "APPLE_LOAD_FAILED"
      | "APPLE_TOO_LARGE"
      | "APPLE_UNSUPPORTED"
      | "APPLE_ENCRYPTED",
  ) {
    super(code);
    this.name = "ApplePreviewError";
  }
}
export function isAppleDocumentFilePath(path: string): boolean {
  return /\.(pages|key|keynote)$/i.test(path);
}
