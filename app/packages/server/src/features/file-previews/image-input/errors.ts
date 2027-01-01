export type ImageInputCode =
  | "IMAGE_ATTACHMENT_INVALID"
  | "IMAGE_ATTACHMENT_VALIDATION_CANCELED"
  | "IMAGE_ATTACHMENT_STAGING_UNAVAILABLE"
  | "IMAGE_ATTACHMENT_CLEANUP_FAILED";

const messages: Record<ImageInputCode, string> = {
  IMAGE_ATTACHMENT_INVALID:
    "This picture can't be sent to this agent. Replace it with a PNG, JPEG, GIF or WebP.",
  IMAGE_ATTACHMENT_VALIDATION_CANCELED: "Sending was canceled. Send the message again.",
  IMAGE_ATTACHMENT_STAGING_UNAVAILABLE:
    "This computer can't save pictures for this agent. Remove them to send your message.",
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
