import { z } from "zod";
import { STUDIO_LOCAL_PROOF_EMIT, type STUDIO_LOCAL_PROOF_LABELS } from "./amble-wire-names.js";
import { PreviewOfferSchema } from "./client-preview.js";
import { PreviewTargetSchema } from "./preview-target.js";

/** Additive optional IPC-only feature; never a remote pairing or general execution contract. */
export const STUDIO_LOCAL_AUTHORITY_PATH = "/api/client-preview/studio-local/authority";
export const STUDIO_LOCAL_CHANNEL_PATH = "/api/client-preview/studio-local";
export const STUDIO_LOCAL_PROOF_WINDOW_MS = 30_000;
export const StudioLocalIdentitySchema = z
  .object({ serverId: z.string().min(1).max(200), daemonPublicKeyB64: z.string().min(1).max(200) })
  .strict();
export type StudioLocalIdentity = z.infer<typeof StudioLocalIdentitySchema>;
export const StudioLocalReadySchema = z
  .object({
    type: z.literal("amble.studio-local.ready"),
    credential: z.string().min(1).max(128),
    offer: PreviewOfferSchema,
  })
  .strict();
export function serializeStudioLocalTarget(target: z.infer<typeof PreviewTargetSchema>): string {
  const parsed = PreviewTargetSchema.parse(target);
  return JSON.stringify([parsed.workspaceId, parsed.scriptName]);
}
export function studioLocalProofPayload(input: {
  path: string;
  identity: StudioLocalIdentity;
  target: string;
  issuedAt: string;
  nonce: string;
  /** Signed-label spelling; the verifier tries every accepted spelling, the signer emits the default. */
  label?: (typeof STUDIO_LOCAL_PROOF_LABELS)[number];
}): string {
  return JSON.stringify([
    input.label ?? STUDIO_LOCAL_PROOF_EMIT,
    input.path,
    input.identity.serverId,
    input.identity.daemonPublicKeyB64,
    input.target,
    input.issuedAt,
    input.nonce,
  ]);
}
