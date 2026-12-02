export type ImageInputCode =
  | "IMAGE_ATTACHMENT_INVALID"
  | "IMAGE_ATTACHMENT_VALIDATION_UNAVAILABLE"
  | "IMAGE_ATTACHMENT_VALIDATION_UNSUPPORTED"
  | "IMAGE_ATTACHMENT_CHECKER_MISSING"
  | "IMAGE_ATTACHMENT_CHECKER_FAILED"
  | "IMAGE_ATTACHMENT_VALIDATION_CANCELED"
  | "IMAGE_ATTACHMENT_STAGING_UNAVAILABLE"
  | "IMAGE_ATTACHMENT_CLEANUP_FAILED";

const messages: Record<ImageInputCode, string> = {
  IMAGE_ATTACHMENT_INVALID:
    "Could not validate every image. Keep your draft and replace the image with a smaller PNG, JPEG, GIF or WebP.",
  IMAGE_ATTACHMENT_VALIDATION_UNAVAILABLE:
    "Image validation is unavailable on this host. Keep your draft and check the host installation.",
  IMAGE_ATTACHMENT_VALIDATION_UNSUPPORTED:
    "Image validation is not supported on this host platform. Keep your draft and use a supported host.",
  IMAGE_ATTACHMENT_CHECKER_MISSING:
    "The image checker is missing from this host installation. Keep your draft and repair or update Amble on the host.",
  IMAGE_ATTACHMENT_CHECKER_FAILED:
    "The image checker could not start or finish successfully on this host. Keep your draft and check the host installation.",
  IMAGE_ATTACHMENT_VALIDATION_CANCELED:
    "Image validation was canceled. Keep your draft and submit it again when access is available.",
  IMAGE_ATTACHMENT_STAGING_UNAVAILABLE:
    "Image files could not be prepared privately on this host. Keep your draft and try again when the host is ready.",
  IMAGE_ATTACHMENT_CLEANUP_FAILED:
    "Temporary image cleanup could not finish. Do not resend this prompt automatically.",
};

export class ImageInputError extends Error {
  constructor(readonly code: ImageInputCode) {
    super(`${code}: ${messages[code]}`);
    this.name = "ImageInputError";
  }
}

export function invalidImage(): never {
  throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
}
