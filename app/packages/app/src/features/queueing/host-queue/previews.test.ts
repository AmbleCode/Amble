import { describe, expect, it } from "vitest";
import { collectRetainedAttachmentIds } from "@/attachments/gc-retention";
import type { ComposerAttachment } from "@/attachments/types";
import { MAX_REMEMBERED_MESSAGES, rememberQueuedImages, useQueuedImages } from "./previews";

const image = (id: string): ComposerAttachment => ({
  kind: "image",
  metadata: {
    id,
    mimeType: "image/png",
    storageType: "web-indexeddb",
    storageKey: id,
    createdAt: 1,
  },
});

describe("queued image previews", () => {
  it("remembers a message's images and keeps their files", () => {
    rememberQueuedImages("one", [image("img-one")]);
    expect(useQueuedImages.getState().images.get("one")).toMatchObject([{ id: "img-one" }]);
    expect(collectRetainedAttachmentIds()).toContain("img-one");
  });

  it("lets the oldest go once there are too many", () => {
    rememberQueuedImages("first", [image("img-first")]);
    for (let index = 0; index < MAX_REMEMBERED_MESSAGES; index += 1) {
      rememberQueuedImages(`later-${index}`, [image(`img-later-${index}`)]);
    }
    expect(useQueuedImages.getState().images.has("first")).toBe(false);
    expect(useQueuedImages.getState().images.size).toBe(MAX_REMEMBERED_MESSAGES);
    expect(collectRetainedAttachmentIds()).not.toContain("img-first");
  });
});
