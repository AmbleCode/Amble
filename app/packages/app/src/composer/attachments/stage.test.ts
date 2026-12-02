import { expect, test, vi } from "vitest";
import type { AttachmentMetadata, ComposerAttachment } from "@/attachments/types";
import { prepareQueuedAttachmentStage } from "./stage";

vi.mock("@/attachments/service", () => ({
  encodeAttachmentsForSend: vi.fn(async () => [{ data: "aGVsbG8=", mimeType: "image/png" }]),
}));

const imageMetadata: AttachmentMetadata = {
  id: "image-1",
  mimeType: "image/png",
  storageType: "web-indexeddb",
  storageKey: "key",
  createdAt: 1,
};

test("leaves an image-bearing item for its client when the host cannot stage images", async () => {
  const attachments: ComposerAttachment[] = [{ kind: "image", metadata: imageMetadata }];
  expect(
    await prepareQueuedAttachmentStage({
      attachments,
      supportsForgeAttachments: true,
      includeImages: false,
    }),
  ).toBeNull();
});

test("stages non-image attachments regardless of the image capability", async () => {
  const attachments: ComposerAttachment[] = [
    { kind: "workspace_file", path: "src/index.ts", selection: { kind: "whole_file" } },
  ];
  const payload = await prepareQueuedAttachmentStage({
    attachments,
    supportsForgeAttachments: true,
    includeImages: false,
  });
  expect(payload?.images).toEqual([]);
  expect(payload?.attachments).toHaveLength(1);
});

test("encodes images when the host can stage them", async () => {
  const attachments: ComposerAttachment[] = [{ kind: "image", metadata: imageMetadata }];
  const payload = await prepareQueuedAttachmentStage({
    attachments,
    supportsForgeAttachments: true,
    includeImages: true,
  });
  expect(payload?.images).toEqual([{ data: "aGVsbG8=", mimeType: "image/png" }]);
});
