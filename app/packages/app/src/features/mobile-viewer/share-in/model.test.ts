import { describe, expect, it } from "vitest";
import { extractSharedImages, isShareInHandoffUrl, SHARE_IN_MAX_IMAGES } from "./model";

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
