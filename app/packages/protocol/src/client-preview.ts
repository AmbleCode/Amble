import { z } from "zod";
import { CLIENT_PREVIEW_DIAGNOSTIC_SOURCES } from "./amble-wire-names.js";
/** Host-owned runtime selection changed; this retires a lease, never a pairing. */
export const PreviewSourceChangedSchema = z
  .object({ type: z.literal("amble.preview.source-changed") })
  .strict();
import { IdentityProofSchema } from "./client-identity.js";
import { RemoteOfferSchema } from "./remote-access.js";
import { PreviewTargetSchema } from "./preview-target.js";
export { PreviewTargetSchema } from "./preview-target.js";
export type { PreviewTarget } from "./preview-target.js";

export const PREVIEW_LAN_BROWSER_TOKEN_PATTERN = /^[a-f0-9]{48}$/;
export const PreviewDirectEndpointSchema = z
  .object({
    kind: z.literal("lan-e2ee-v1"),
    address: z
      .string()
      .max(15)
      .refine((value) => {
        const parts = value.split(".");
        return (
          parts.length === 4 &&
          parts.every((part) => /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255) &&
          (parts[0] === "10" ||
            (parts[0] === "172" && Number(parts[1]) >= 16 && Number(parts[1]) <= 31) ||
            (parts[0] === "192" && parts[1] === "168") ||
            // COMPAT(previewOverlayDirect): an owner overlay (Tailscale-style) address is
            // offered only to clients that ask for it in the preview-offer request, so an
            // older client never parses this range. Remove the ownership gate after
            // 2027-05-31 and the supported previous-client floor understands it.
            (parts[0] === "100" && Number(parts[1]) >= 64 && Number(parts[1]) <= 127))
        );
      }),
    port: z.number().int().min(1).max(65535),
    /**
     * Per-invitation secret that admits one browser to the pinned LAN listener.
     * A browser cannot set request headers, so the listener's `Origin` refusal
     * cannot be satisfied by a browser; this token rides the WebSocket
     * subprotocol instead, which a browser can set and an arbitrary page cannot
     * know. It lives only as long as the invitation that carries it, so a
     * consumed, cancelled or expired invitation stops admitting browsers.
     * Optional so a host or client that predates it keeps relay-only behavior
     * rather than failing open.
     */
    browserToken: z.string().regex(PREVIEW_LAN_BROWSER_TOKEN_PATTERN).optional(),
  })
  .strict();
/** V2 absence of relay means no cloud fallback. Legacy offers remain relay-only. */
export const PreviewOfferSchema = z.union([
  RemoteOfferSchema,
  z
    .object({
      version: z.literal(2),
      serverId: z.string().min(1).max(200),
      daemonPublicKeyB64: z.string().min(1).max(200),
      // COMPAT(previewOverlayDirect): `direct` was required. It stays the LAN candidate and
      // remains present for every client that can receive this version; `overlay` is the
      // owner-overlay candidate and is offered only to clients that request it.
      direct: PreviewDirectEndpointSchema.optional(),
      overlay: PreviewDirectEndpointSchema.optional(),
      relay: z
        .object({ endpoint: z.string().min(1).max(300), useTls: z.boolean() })
        .strict()
        .optional(),
    })
    .strict()
    .refine((value) => value.direct !== undefined || value.overlay !== undefined, {
      message: "A version 2 offer needs a direct or overlay endpoint",
    }),
]);
export type PreviewOffer = z.infer<typeof PreviewOfferSchema>;
export type PreviewDirectEndpoint = z.infer<typeof PreviewDirectEndpointSchema>;

/**
 * The one host-configured stream source an app-only share may be viewed
 * through, with the interaction level the owner chose for that share.
 *
 * A share names a workspace and script; a stream source names a host capture
 * target. The owner picks the source explicitly when sharing rather than the
 * host inferring one, so a viewer can never be bound to a stream the owner did
 * not choose. Absent on a share means web-service viewing only, which renders on
 * the host's own machine and nowhere else.
 */
export const PreviewStreamScopeSchema = z
  .object({
    sourceId: z.string().min(1).max(200),
    grant: z.enum(["view", "control"]),
  })
  .strict();
export type PreviewStreamScope = z.infer<typeof PreviewStreamScopeSchema>;

/**
 * A deliberately non-textual diagnostic emitted by the Amble Android client or
 * its isolated generated-app WebView. Raw console messages, URLs, source and
 * credentials are intentionally not representable by this contract.
 */
export const PreviewDiagnosticCodeSchema = z.enum([
  "PREVIEW_MOBILE_OPEN_FAILED",
  "PREVIEW_MOBILE_STATUS_FAILED",
  "PREVIEW_MOBILE_STREAM_FAILED",
  "PREVIEW_WEBVIEW_CREATED",
  "PREVIEW_PAGE_STARTED",
  "PREVIEW_PAGE_READY",
  "PREVIEW_TLS_REJECTED",
  "PREVIEW_NAVIGATION_BLOCKED",
  "RUNTIME_CAPABILITY_DENIED",
  "PREVIEW_WEB_RESOURCE_FAILED",
  "PREVIEW_WEB_HTTP_FAILED",
  "PREVIEW_WEB_RENDERER_GONE",
  "GENERATED_APP_CONSOLE_WARNING",
  "GENERATED_APP_CONSOLE_ERROR",
]);
export type PreviewDiagnosticCode = z.infer<typeof PreviewDiagnosticCodeSchema>;

export const PreviewDiagnosticEntrySchema = z
  .object({
    occurredAt: z.number().int().nonnegative(),
    source: z.enum([...CLIENT_PREVIEW_DIAGNOSTIC_SOURCES, "generated-app"]),
    level: z.enum(["info", "warning", "error"]),
    code: PreviewDiagnosticCodeSchema,
    line: z.number().int().nonnegative().max(10_000_000).optional(),
    status: z.number().int().min(100).max(599).optional(),
    nativeErrorCode: z.number().int().min(-100_000).max(100_000).optional(),
    messageLength: z.number().int().nonnegative().max(10_000_000).optional(),
    fingerprint: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    mainFrame: z.boolean().optional(),
    rendererCrashed: z.boolean().optional(),
  })
  .strict();
export type PreviewDiagnosticEntry = z.infer<typeof PreviewDiagnosticEntrySchema>;

export const PreviewDiagnosticsRequestSchema = z
  .object({
    type: z.literal("amble.preview.diagnostics"),
    credential: z.string().max(128),
    remote: PreviewTargetSchema.optional(),
    entries: z.array(PreviewDiagnosticEntrySchema).min(1).max(16),
  })
  .strict();

export const PreviewDenialSchema = z
  .object({
    type: z.literal("amble.preview.denied"),
    code: z.enum([
      "PREVIEW_ACCESS_DENIED",
      "PREVIEW_PAID_REQUIRED",
      "PAIRING_IDENTITY_DENIED",
      "PAIRING_IDENTITY_REQUIRED",
      "PAIRING_STORAGE_REPAIR_REQUIRED",
      "PAIRING_LIMIT_REACHED",
      "PAIRING_REAPPROVAL_REQUIRED",
    ]),
  })
  .strict();

// Negotiated once before native app bytes flow. Credit acknowledges completed
// destination writes, keeping WebSocket implementations without drain bounded.
export const PREVIEW_CREDIT_WINDOW = 262144;
export const PREVIEW_FRAME_BYTES = 65536;
export const PreviewCreditSchema = z
  .object({
    type: z.literal("amble.preview.credit"),
    bytes: z.number().int().positive().max(PREVIEW_CREDIT_WINDOW),
  })
  .strict();

// App-user account wire contract for the preview channel. Association attaches a
// live account session to an existing paired preview credential; restoration
// hands a verified app user host-issued grants for its live original grants.
// The host admission path refuses any frame over 8192 bytes; the 4096-byte token
// bound keeps the whole envelope within that.
export const PreviewAccountAssociateSchema = z
  .object({
    type: z.literal("amble.preview.associate"),
    credential: z.string().max(128),
    accessToken: z.string().min(20).max(4096),
    identity: IdentityProofSchema,
  })
  .strict();
export type PreviewAccountAssociate = z.infer<typeof PreviewAccountAssociateSchema>;

export const PreviewAccountRestoreSchema = z
  .object({
    type: z.literal("amble.preview.restore"),
    accessToken: z.string().min(20).max(4096),
    identity: IdentityProofSchema,
  })
  .strict();
export type PreviewAccountRestore = z.infer<typeof PreviewAccountRestoreSchema>;

export const PreviewAccountAssociatedSchema = z
  .object({
    type: z.literal("amble.preview.associated"),
    appId: z.string().uuid(),
  })
  .strict();
export type PreviewAccountAssociated = z.infer<typeof PreviewAccountAssociatedSchema>;

export const PreviewAccountRestoredSchema = z
  .object({
    type: z.literal("amble.preview.restored"),
    grants: z
      .array(
        z
          .object({
            appId: z.string().uuid(),
            target: PreviewTargetSchema,
            credential: z.string().max(128),
          })
          .strict(),
      )
      .min(1)
      .max(256),
  })
  .strict();
export type PreviewAccountRestored = z.infer<typeof PreviewAccountRestoredSchema>;
