import { describe, expect, it } from "vitest";
import {
  extractSharedContent,
  extractSharedImages,
  isShareInHandoffUrl,
  SHARE_IN_MAX_IMAGES,
} from "./model";

const file = (mimeType: string, path = "file:///tmp/a.png") => ({
  fileName: "a",
  mimeType,
  path,
  size: null,
  width: null,
  height: null,
  duration: null,
});

describe("extractSharedImages", () => {
  it("keeps images and counts everything else as skipped", () => {
    const result = extractSharedImages({
      files: [file("image/png"), file("application/pdf"), file("image/heic")],
      text: null,
      webUrl: null,
    });
    expect(result.images.map((i) => i.mimeType)).toEqual(["image/png", "image/heic"]);
    expect(result.skippedCount).toBe(1);
  });

  it("drops entries without a readable path", () => {
    const result = extractSharedImages({
      files: [file("image/png", "")],
      text: null,
      webUrl: null,
    });
    expect(result.images).toEqual([]);
    expect(result.skippedCount).toBe(1);
  });

  it("bounds the number of images", () => {
    const files = Array.from({ length: SHARE_IN_MAX_IMAGES + 3 }, () => file("image/jpeg"));
    const result = extractSharedImages({ files, text: null, webUrl: null });
    expect(result.images).toHaveLength(SHARE_IN_MAX_IMAGES);
    expect(result.skippedCount).toBe(3);
  });

  it("reports a text-only or link-only share as skipped", () => {
    expect(extractSharedImages({ files: null, text: "hi", webUrl: null }).skippedCount).toBe(1);
    expect(
      extractSharedImages({ files: null, text: null, webUrl: "https://a.b" }).skippedCount,
    ).toBe(1);
  });
});

describe("isShareInHandoffUrl", () => {
  it("matches the iOS extension handoff only", () => {
    expect(isShareInHandoffUrl("amble://dataUrl=ambleShareKey")).toBe(true);
    expect(isShareInHandoffUrl("amble://dataUrl=ambleShareKey#weburl")).toBe(true);
    expect(isShareInHandoffUrl("amble://account/callback")).toBe(false);
    expect(isShareInHandoffUrl("/settings")).toBe(false);
  });
});

describe("extractSharedContent", () => {
  it("keeps images, documents, text and a link from one share", () => {
    const result = extractSharedContent({
      files: [
        file("image/png"),
        file("application/pdf", "file:///tmp/a.pdf"),
        file("text/plain", "file:///tmp/n.txt"),
      ],
      text: "Notes",
      webUrl: "https://example.com",
    });
    expect(result.images).toHaveLength(1);
    expect(result.documents.map((d) => [d.mimeType, d.fileName])).toEqual([
      ["application/pdf", "a"],
      ["text/plain", "a"],
    ]);
    expect(result.text).toBe("Notes\nhttps://example.com");
    expect(result.skippedCount).toBe(0);
  });

  it("uses the shared link when there is no separate text, without repeating it", () => {
    expect(extractSharedContent({ files: null, text: null, webUrl: "https://a.b" }).text).toBe(
      "https://a.b",
    );
    expect(
      extractSharedContent({ files: null, text: "https://a.b", webUrl: "https://a.b" }).text,
    ).toBe("https://a.b");
    expect(extractSharedContent({ files: null, text: "  ", webUrl: null }).text).toBeNull();
  });

  it("bounds documents and counts unreadable files as skipped", () => {
    const many = Array.from({ length: 13 }, (_, index) =>
      file("application/pdf", `file:///tmp/${index}.pdf`),
    );
    const result = extractSharedContent({
      files: [...many, file("image/png", "")],
      text: "hello",
      webUrl: null,
    });
    expect(result.documents).toHaveLength(10);
    expect(result.skippedCount).toBe(4);
    expect(result.text).toBe("hello");
  });
});
