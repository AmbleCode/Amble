import { z } from "zod";
import { PreviewTargetSchema } from "./preview-target.js";

export const PREVIEW_AUTH_INTENT_PATH = "/__amble/preview-auth/start";
export const PREVIEW_AUTH_EVENT = "amble:preview-auth";
export const PREVIEW_AUTH_USER_AGENT = "AmblePreviewAuth/1";
export const PREVIEW_AUTH_TIMEOUT_MS = 180_000;
const Id = z.string().regex(/^[A-Za-z0-9_-]{32,128}$/);
const ProviderId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
function hasUnsafePathCharacter(value: string): boolean {
  if (/[?#\\]/.test(value)) return true;
  for (const character of value) {
    if (character.charCodeAt(0) <= 0x20) return true;
  }
  return false;
}

export function isPreviewAuthPath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//") || value.length > 512) return false;
  if (hasUnsafePathCharacter(value)) return false;
  try {
    const decoded = decodeURIComponent(value);
    if (hasUnsafePathCharacter(decoded) || decoded.startsWith("//")) return false;
    if (decoded.split("/").some((part) => part === "." || part === "..")) return false;
    return new URL(value, "https://preview.invalid").pathname === value;
  } catch {
    return false;
  }
}

export function isPreviewAuthOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.origin !== value ||
      url.username ||
      url.password ||
      url.port
    )
      return false;
    const host = url.hostname.toLowerCase();
    // Only DNS public origins are declared. No address literal, single-label,
    // loopback or local-network name can nominate a host service to the browser.
    return (
      host.includes(".") &&
      !/^[\d.]+$/.test(host) &&
      !host.includes(":") &&
      !/\.(localhost|local|internal|lan|home|test)$/.test(host) &&
      !host.endsWith(".") &&
      /^[a-z0-9.-]+$/.test(host)
    );
  } catch {
    return false;
  }
}

export const PreviewAuthIntentSchema = z
  .object({ providerId: ProviderId, appAttemptId: Id })
  .strict();
export type PreviewAuthIntent = z.infer<typeof PreviewAuthIntentSchema>;
export const PreviewAuthCapturedIntentSchema = PreviewAuthIntentSchema.extend({
  documentId: Id,
}).strict();
export type PreviewAuthCapturedIntent = z.infer<typeof PreviewAuthCapturedIntentSchema>;
export const PreviewAuthCompletionSchema = z
  .object({
    mode: z.enum(["event", "navigate"]),
    path: z.string().refine(isPreviewAuthPath),
  })
  .strict();
export const PreviewAuthConfigurationSchema = z
  .object({
    version: z.literal(1),
    providers: z
      .array(
        z
          .object({
            id: ProviderId,
            label: z.string().trim().min(1).max(80),
            scripts: z.array(z.string().min(1).max(200)).min(1).max(16),
            launch: z
              .object({
                origin: z.string().max(512).refine(isPreviewAuthOrigin),
                path: z.string().refine(isPreviewAuthPath),
              })
              .strict(),
            completion: PreviewAuthCompletionSchema,
          })
          .strict(),
      )
      .min(1)
      .max(8),
  })
  .strict()
  .refine((value) => new Set(value.providers.map((p) => p.id)).size === value.providers.length);
export type PreviewAuthConfiguration = z.infer<typeof PreviewAuthConfigurationSchema>;
export type PreviewAuthProvider = PreviewAuthConfiguration["providers"][number];
export const PreviewAuthDeadlineSchema = z
  .object({
    issuedAt: z.number().int().nonnegative().safe(),
    expiresAt: z.number().int().nonnegative().safe(),
  })
  .strict()
  .refine(
    (value) =>
      value.expiresAt >= value.issuedAt &&
      value.expiresAt - value.issuedAt <= PREVIEW_AUTH_TIMEOUT_MS,
  );
export const PreviewAuthSignalSchema = z
  .object({
    version: z.literal(1),
    appAttemptId: Id,
    outcome: z.enum(["returned", "cancelled"]),
    completion: PreviewAuthCompletionSchema,
    deadline: PreviewAuthDeadlineSchema,
    documentId: Id.optional(),
  })
  .strict();
export type PreviewAuthSignal = z.infer<typeof PreviewAuthSignalSchema>;

const Access = {
  credential: z.string().min(1).max(128),
  token: z.string().min(1).max(128),
  remote: PreviewTargetSchema.optional(),
  renderId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{32}$/)
    .optional(),
};
export const PreviewAuthRequestSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("amble.preview.auth.begin"),
      ...Access,
      intent: PreviewAuthIntentSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.preview.auth.status"),
      ...Access,
      attemptId: Id.optional(),
      includePreviewAuthentication: z.literal(true).optional(),
    })
    .strict(),
  z.object({ type: z.literal("amble.preview.auth.complete"), ...Access, attemptId: Id }).strict(),
  z.object({ type: z.literal("amble.preview.auth.cancel"), ...Access, attemptId: Id }).strict(),
]);
export type PreviewAuthRequest = z.infer<typeof PreviewAuthRequestSchema>;
export const PreviewAuthFailureCodeSchema = z.enum([
  "PREVIEW_AUTH_SETUP_REQUIRED",
  "PREVIEW_AUTH_EXPIRED",
  "PREVIEW_AUTH_REPLAY",
  "PREVIEW_AUTH_CHANGED",
]);
export const PreviewAuthResponseSchema = z
  .object({
    type: z.literal("amble.preview.auth.status"),
    state: z.enum([
      "unavailable",
      "idle",
      "intent",
      "pending",
      "returned",
      "cancelled",
      "expired",
      "failed",
    ]),
    previewAuthentication: z.literal(true).optional(),
    intent: PreviewAuthIntentSchema.optional(),
    attemptId: Id.optional(),
    appAttemptId: Id.optional(),
    expiresAt: z.number().finite().optional(),
    remainingMs: z.number().int().min(0).max(PREVIEW_AUTH_TIMEOUT_MS).optional(),
    providerLabel: z.string().max(80).optional(),
    hostname: z.string().max(253).optional(),
    launchUrl: z.string().max(2048).optional(),
    signal: PreviewAuthSignalSchema.optional(),
    code: PreviewAuthFailureCodeSchema.optional(),
  })
  .strict();
export type PreviewAuthResponse = z.infer<typeof PreviewAuthResponseSchema>;

/** A page nominates an intent, never launch/callback authority. */
export function parsePreviewAuthIntent(raw: string, appOrigin: string): PreviewAuthIntent | null {
  if (raw.length > 1024) return null;
  try {
    const url = new URL(raw);
    if (url.origin !== appOrigin || url.pathname !== PREVIEW_AUTH_INTENT_PATH || url.hash)
      return null;
    const keys = [...url.searchParams.keys()];
    if (keys.length !== 2 || !keys.includes("provider") || !keys.includes("request")) return null;
    const parsed = PreviewAuthIntentSchema.safeParse({
      providerId: url.searchParams.get("provider"),
      appAttemptId: url.searchParams.get("request"),
    });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
