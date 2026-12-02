import { type STUDIO_LOCAL_PROOF_LABELS } from "@getpaseo/protocol/lyre-wire-names";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { PreviewTargetSchema, type PreviewTarget } from "@getpaseo/protocol/preview-target";

import {
  serializeStudioLocalTarget,
  studioLocalProofPayload,
  type StudioLocalIdentity,
} from "@getpaseo/protocol/studio-local-preview";
export {
  STUDIO_LOCAL_AUTHORITY_PATH,
  STUDIO_LOCAL_CHANNEL_PATH,
  STUDIO_LOCAL_PROOF_WINDOW_MS,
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
export function studioLocalMac(
  proof: string,
  input: {
    path: string;
    identity: StudioLocalIdentity;
    target: string;
    issuedAt: string;
    nonce: string;
    label?: (typeof STUDIO_LOCAL_PROOF_LABELS)[number];
  },
): string {
  return createHmac("sha256", proof).update(studioLocalProofPayload(input)).digest("hex");
}
export function equalMac(actual: string, expected: string): boolean {
  return (
    /^[a-f0-9]{64}$/.test(actual) &&
    /^[a-f0-9]{64}$/.test(expected) &&
    timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"))
  );
}
export const studioProofFingerprint = (proof: string) =>
  createHash("sha256").update(proof).digest("hex");
