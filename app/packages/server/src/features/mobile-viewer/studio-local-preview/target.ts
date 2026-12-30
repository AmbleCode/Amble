import { PreviewTargetSchema, type PreviewTarget } from "@getpaseo/protocol/preview-target";
import { serializeStudioLocalTarget } from "@getpaseo/protocol/studio-local-preview";
export {
  STUDIO_LOCAL_AUTHORITY_PATH,
  STUDIO_LOCAL_CHANNEL_PATH,
} from "@getpaseo/protocol/studio-local-preview";
export type { StudioLocalIdentity } from "@getpaseo/protocol/studio-local-preview";
export function encodeStudioLocalTarget(target: PreviewTarget): string {
  return Buffer.from(serializeStudioLocalTarget(target)).toString("base64url");
}
export function decodeStudioLocalTarget(encoded: string): PreviewTarget {
  const parts: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  if (!Array.isArray(parts) || parts.length !== 2) throw new Error("PREVIEW_ACCESS_DENIED");
  const target = PreviewTargetSchema.parse({ workspaceId: parts[0], scriptName: parts[1] });
  if (encodeStudioLocalTarget(target) !== encoded) throw new Error("PREVIEW_ACCESS_DENIED");
  return target;
}
