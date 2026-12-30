import type { PreviewTarget } from "@getpaseo/protocol/preview-target";
import { serializeStudioLocalTarget } from "@getpaseo/protocol/studio-local-preview";

export function encodeStudioLocalTarget(target: PreviewTarget): string {
  return Buffer.from(serializeStudioLocalTarget(target)).toString("base64url");
}
