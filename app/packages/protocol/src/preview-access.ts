import { z } from "zod";
import { PreviewOfferSchema, PreviewStreamScopeSchema } from "./client-preview.js";
import { NativePreviewGrantScopeSchema } from "./native-preview.js";
import { ViewerAppResponseSchema } from "./viewer-app.js";

const Id = z.string().min(1).max(200);
const Target = z.object({ workspaceId: Id, scriptName: Id }).strict();

/** Owner display metadata only; pairing secrets and host source paths are excluded. */
export const PreviewAccessStateSchema = z
  .object({
    remotePreview: z.boolean(),
    buildDownloadsSupported: z.literal(true).optional(),
    targets: z
      .array(
        ViewerAppResponseSchema.shape.payload.shape.targets.element
          .extend({
            buildDownloads: z.literal(true).optional(),
          })
          .strict(),
      )
      .max(4096),
    nativeTargets: z
      .array(Target.extend({ projectId: Id, targetId: Id, title: z.string().max(2000) }).strict())
      .max(4096),
    devices: z
      .array(
        Target.extend({
          id: Id,
          label: z.string().max(80),
          pairedBy: Id.optional(),
          pairedAt: z.number().optional(),
          lastSeenAt: z.number().optional(),
          launchPolicy: z.enum(["start-or-attach", "attach-only"]),
          nativeScope: NativePreviewGrantScopeSchema.optional(),
          desktopAccess: z.boolean(),
        }).strict(),
      )
      .max(256),
    selections: z.array(Target).max(256),
    streamSources: z
      .array(z.object({ id: Id, displayLabel: z.string().max(2000).optional() }).strict())
      .max(256),
  })
  .strict();
export type PreviewAccessState = z.infer<typeof PreviewAccessStateSchema>;

export const PreviewAccessApprovalSchema = Target.extend({
  label: z.string().trim().min(1).max(80),
  streamScope: PreviewStreamScopeSchema.optional(),
}).strict();
export type PreviewAccessApproval = z.infer<typeof PreviewAccessApprovalSchema>;
export const PreviewAccessRevocationSchema = z.object({ deviceId: Id }).strict();
export type PreviewAccessRevocation = z.infer<typeof PreviewAccessRevocationSchema>;
export const PreviewAccessInvitationSchema = z
  .object({ code: z.string().min(1).max(128), offer: PreviewOfferSchema })
  .strict();
export type PreviewAccessInvitation = z.infer<typeof PreviewAccessInvitationSchema>;

export const PreviewAccessStateRequestSchema = z
  .object({
    type: z.literal("preview.access.state.request"),
    requestId: Id,
  })
  .strict();
export const PreviewAccessApproveRequestSchema = PreviewAccessApprovalSchema.extend({
  type: z.literal("preview.access.approve.request"),
  requestId: Id,
}).strict();
export const PreviewAccessRevokeRequestSchema = PreviewAccessRevocationSchema.extend({
  type: z.literal("preview.access.revoke.request"),
  requestId: Id,
}).strict();
/**
 * One finished item an add-on offers for watch-only sharing. Share it with an ordinary approve
 * request for its `workspaceId` and `scriptName`. Deliberately open so later items stay readable:
 * clients ignore unknown fields and treat an unknown `kind` as a generic item.
 */
export const SharedContentItemSchema = z.object({
  workspaceId: Id,
  scriptName: Id,
  addonId: Id,
  title: z.string().min(1).max(200),
  kind: z.string().min(1).max(40),
  bytes: z.number().int().min(1),
  durationSeconds: z.number().positive().optional(),
  createdAt: z.string().max(40).optional(),
});
export type SharedContentItem = z.infer<typeof SharedContentItemSchema>;
export const PreviewAccessContentRequestSchema = z
  .object({
    type: z.literal("preview.access.content.request"),
    requestId: Id,
    workspaceId: Id,
  })
  .strict();
export const PreviewAccessContentResponseSchema = z
  .object({
    type: z.literal("preview.access.content.response"),
    payload: z.object({ requestId: Id, items: z.array(SharedContentItemSchema).max(1024) }),
  })
  .strict();

export type PreviewAccessRequest =
  | z.infer<typeof PreviewAccessContentRequestSchema>
  | z.infer<typeof PreviewAccessStateRequestSchema>
  | z.infer<typeof PreviewAccessApproveRequestSchema>
  | z.infer<typeof PreviewAccessRevokeRequestSchema>;

export const PreviewAccessStateResponseSchema = z
  .object({
    type: z.literal("preview.access.state.response"),
    payload: z.object({ requestId: Id, state: PreviewAccessStateSchema }).strict(),
  })
  .strict();
export const PreviewAccessApproveResponseSchema = z
  .object({
    type: z.literal("preview.access.approve.response"),
    payload: PreviewAccessInvitationSchema.extend({ requestId: Id }).strict(),
  })
  .strict();
export const PreviewAccessRevokeResponseSchema = z
  .object({
    type: z.literal("preview.access.revoke.response"),
    payload: z.object({ requestId: Id, ok: z.literal(true) }).strict(),
  })
  .strict();
