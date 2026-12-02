import { expect, test } from "vitest";
import {
  IMAGE_REVIEW_NOTICE_VERSION,
  ImageReviewPrepareRequestSchema,
  ImageReviewProofSchema,
  ImageDestinationSchema,
  ImageReviewImagesSchema,
  imageReviewContent,
} from "./image-consent.js";

const image = { sha256: "a".repeat(64), byteSize: 10, mimeType: "image/png" };
const request = {
  type: "image_review_prepare_request",
  requestId: "request",
  agentId: "agent",
  messageId: "attempt",
  contentSha256: "b".repeat(64),
  images: [image],
  noticeVersion: IMAGE_REVIEW_NOTICE_VERSION,
};

test("review preparation is strictly metadata-only", () => {
  expect(ImageReviewPrepareRequestSchema.safeParse(request).success).toBe(true);
  expect(ImageReviewPrepareRequestSchema.safeParse({ ...request, data: "pixels" }).success).toBe(
    false,
  );
  expect(
    ImageReviewPrepareRequestSchema.safeParse({
      ...request,
      images: [{ ...image, data: "pixels" }],
    }).success,
  ).toBe(false);
});
test.each([0, -1, 6 * 1024 * 1024 + 1, 1.5])("rejects invalid per-image size %s", (byteSize) => {
  expect(ImageReviewImagesSchema.safeParse([{ ...image, byteSize }]).success).toBe(false);
});
test("enforces the existing aggregate byte bound without inventing an image count quota", () => {
  expect(ImageReviewImagesSchema.safeParse(Array.from({ length: 129 }, () => image)).success).toBe(
    true,
  );
  expect(
    ImageReviewImagesSchema.safeParse(
      Array.from({ length: 3 }, () => ({ ...image, byteSize: 6 * 1024 * 1024 })),
    ).success,
  ).toBe(false);
});
test("requires separate true confirmations and the current notice", () => {
  const proof = {
    reviewId: "a55b41d4-5b9e-44d1-8f68-8d633ed94ad1",
    noticeVersion: IMAGE_REVIEW_NOTICE_VERSION,
    transferConfirmed: true,
    externalServiceConfirmed: true,
  };
  expect(ImageReviewProofSchema.safeParse(proof).success).toBe(true);
  expect(
    ImageReviewProofSchema.safeParse({ ...proof, externalServiceConfirmed: false }).success,
  ).toBe(false);
  expect(ImageReviewProofSchema.safeParse({ ...proof, transferConfirmed: undefined }).success).toBe(
    false,
  );
  expect(ImageReviewProofSchema.safeParse({ ...proof, noticeVersion: "other" }).success).toBe(
    false,
  );
});
test.each([
  "https://user:secret@example.com",
  "https://example.com/path",
  "https://example.com?key=secret",
  "file:///private",
  "https://example.com#secret",
])("public destination cannot carry a credential/path/query: %s", (origin) => {
  expect(
    ImageDestinationSchema.safeParse({
      provider: "service",
      model: "model",
      origin,
      provenance: "runtime_reported",
    }).success,
  ).toBe(false);
});
test("text/context commitment is stable across object key order and distinguishes context changes", () => {
  expect(imageReviewContent("inspect", [{ a: 1, b: 2 }])).toBe(
    imageReviewContent("inspect", [{ b: 2, a: 1 }]),
  );
  expect(imageReviewContent("inspect", [{ a: 1 }])).not.toBe(
    imageReviewContent("inspect", [{ a: 2 }]),
  );
});
