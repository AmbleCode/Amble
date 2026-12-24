// COMPAT(imageConsentRemoved): host-side image destination review was removed 2026-11-17. These
// schemas stay parseable for older peers; no current host or client sends or answers them.
import { z } from "zod";

import {
  IMAGE_REVIEW_NOTICE_VERSIONS,
  IMAGE_REVIEW_NOTICE_VERSION_EMIT,
} from "./amble-wire-names.js";

/** COMPAT(ambleWireNames): emitted in the v0.1.11 spelling; both spellings are accepted. */
export const IMAGE_REVIEW_NOTICE_VERSION = IMAGE_REVIEW_NOTICE_VERSION_EMIT;
const id = z.string().min(1).max(256);
const label = z
  .string()
  .min(1)
  .max(160)
  // eslint-disable-next-line no-control-regex -- public labels must exclude control bytes.
  .regex(/^[^\u0000-\u001f\u007f]+$/u);

/** Metadata only: no image bytes, filenames, paths or provider credentials. */
export const ImageReviewImageSchema = z
  .object({
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
    mimeType: z.enum(["image/png", "image/jpeg"]),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(6 * 1024 * 1024),
  })
  .strict();
export const ImageReviewImagesSchema = z
  .array(ImageReviewImageSchema)
  .min(1)
  .refine(
    (images) => images.reduce((total, image) => total + image.byteSize, 0) <= 12 * 1024 * 1024,
    "Prepared images exceed the request byte limit",
  );

export const ImageDestinationSchema = z
  .object({
    provider: label,
    model: label,
    origin: z
      .string()
      .max(512)
      .refine((value) => {
        try {
          const url = new URL(value);
          return (
            ["http:", "https:"].includes(url.protocol) &&
            url.origin === value &&
            !url.username &&
            !url.password
          );
        } catch {
          return false;
        }
      }),
    provenance: z.literal("runtime_reported"),
  })
  .strict();

export const ImageReviewContextSchema = z
  .object({
    hostId: id,
    agentId: id,
    projectId: id,
    projectLabel: label,
    workspaceId: id,
    workspaceLabel: label,
    destination: ImageDestinationSchema,
  })
  .strict();

export const ImageReviewSchema = z
  .object({
    reviewId: z.string().uuid(),
    messageId: id,
    contentSha256: z.string().regex(/^[a-f0-9]{64}$/u),
    noticeVersion: z.enum(IMAGE_REVIEW_NOTICE_VERSIONS),
    context: ImageReviewContextSchema,
    images: ImageReviewImagesSchema,
  })
  .strict();

export const ImageReviewProofSchema = z
  .object({
    reviewId: z.string().uuid(),
    noticeVersion: z.enum(IMAGE_REVIEW_NOTICE_VERSIONS),
    transferConfirmed: z.literal(true),
    externalServiceConfirmed: z.literal(true),
  })
  .strict();

export const ImageReviewPrepareRequestSchema = z
  .object({
    type: z.literal("image_review_prepare_request"),
    requestId: id,
    agentId: id,
    messageId: id,
    contentSha256: z.string().regex(/^[a-f0-9]{64}$/u),
    images: ImageReviewImagesSchema,
    noticeVersion: z.enum(IMAGE_REVIEW_NOTICE_VERSIONS),
  })
  .strict();
export const ImageReviewPrepareResponseSchema = z
  .object({
    type: z.literal("image_review_prepare_response"),
    payload: z
      .object({ requestId: id, review: ImageReviewSchema.nullable(), error: z.string().nullable() })
      .strict(),
  })
  .strict();
export const ImageReviewCancelRequestSchema = z
  .object({
    type: z.literal("image_review_cancel_request"),
    requestId: id,
    agentId: id,
    reviewId: z.string().uuid(),
  })
  .strict();
export const ImageReviewCancelResponseSchema = z
  .object({
    type: z.literal("image_review_cancel_response"),
    payload: z.object({ requestId: id, error: z.string().nullable() }).strict(),
  })
  .strict();

export type ImageDestination = z.infer<typeof ImageDestinationSchema>;
export type ImageReviewImage = z.infer<typeof ImageReviewImageSchema>;
export type ImageReviewContext = z.infer<typeof ImageReviewContextSchema>;
export type ImageReview = z.infer<typeof ImageReviewSchema>;
export type ImageReviewProof = z.infer<typeof ImageReviewProofSchema>;

/** Stable JSON for the wire text/context commitment; images are committed separately. */
export function imageReviewContent(text: string, attachments: unknown = []): string {
  return JSON.stringify([text, attachments ?? []], (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => {
            if (a < b) return -1;
            return a > b ? 1 : 0;
          }),
        )
      : value,
  );
}
