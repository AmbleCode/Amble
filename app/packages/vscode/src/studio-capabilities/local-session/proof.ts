import { type STUDIO_LOCAL_PROOF_LABELS } from "@amble/protocol/amble-wire-names";
import { createHmac } from "node:crypto";
import type { PreviewTarget } from "@amble/protocol/preview-target";
import {
  serializeStudioLocalTarget,
  studioLocalProofPayload,
  type StudioLocalIdentity,
} from "@amble/protocol/studio-local-preview";
export function encodeStudioLocalTarget(target: PreviewTarget): string {
  return Buffer.from(serializeStudioLocalTarget(target)).toString("base64url");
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
