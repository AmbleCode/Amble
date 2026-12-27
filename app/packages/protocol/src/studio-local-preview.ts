import { z } from "zod";
import { PreviewOfferSchema } from "./client-preview.js";
import { PreviewTargetSchema } from "./preview-target.js";

/** Additive optional IPC-only feature; never a remote pairing or general execution contract. */
export const STUDIO_LOCAL_AUTHORITY_PATH = "/api/client-preview/studio-local/authority";
export const STUDIO_LOCAL_CHANNEL_PATH = "/api/client-preview/studio-local";
export const StudioLocalIdentitySchema = z
  .object({ serverId: z.string().min(1).max(200), daemonPublicKeyB64: z.string().min(1).max(200) })
  .strict();
export type StudioLocalIdentity = z.infer<typeof StudioLocalIdentitySchema>;
export const StudioLocalReadySchema = z
  .object({
    type: z.literal("lyre.studio-local.ready"),
    credential: z.string().min(1).max(128),
    offer: PreviewOfferSchema,
  })
  .strict();
export function serializeStudioLocalTarget(target: z.infer<typeof PreviewTargetSchema>): string {
  const parsed = PreviewTargetSchema.parse(target);
  return JSON.stringify([parsed.workspaceId, parsed.scriptName]);
}
