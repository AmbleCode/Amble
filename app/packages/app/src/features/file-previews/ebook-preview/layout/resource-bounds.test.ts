import { expect, it, vi } from "vitest";
import { AssetBroker, AssetCache } from "./assets";
import { sanitizeXhtml, type MarkupAssets } from "./xhtml";
import { LAYOUT_LIMITS } from "./limits";
import type { EbookPackage } from "../model";
const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);
it("refuses image MIME/signature conflicts rather than trusting the declared container", async () => {
  const publication: EbookPackage = {
    identifier: "",
    rendition: "reflowable",
    resolve: (_base, href) => href,
    resource: (path) => ({
      path,
      mediaType: "image/jpeg",
      size: PNG.length,
      read: async () => PNG,
    }),
  };
  const broker = new AssetBroker(publication);
  broker.want("a.jpg", "image");
  await broker.prepare();
  expect(broker.get("a.jpg", "image")).toBeUndefined();
  expect(broker.denied).toEqual({ "image-type": 1 });
});
it("does not read additional distinct images after the per-chapter admission count is exhausted", async () => {
  const read = vi.fn(async () => PNG);
  const publication: EbookPackage = {
    identifier: "",
    rendition: "reflowable",
    resolve: (_base, href) => href,
    resource: (path) => ({ path, mediaType: "image/png", size: PNG.length, read }),
  };
  const broker = new AssetBroker(publication);
  for (let index = 0; index < LAYOUT_LIMITS.images.count + 3; index += 1)
    broker.want(`${index}.png`, "image");
  await broker.prepare();
  expect(read).toHaveBeenCalledTimes(LAYOUT_LIMITS.images.count);
  expect(broker.denied["image-limit"]).toBe(3);
});
it("bounds repeated image and media uses independently of distinct package resources", async () => {
  const assets: MarkupAssets = {
    image: () => "data:image/png;base64,aA==",
    media: () => "data:audio/mpeg;base64,aA==",
    css: { resolve: () => undefined },
  };
  const source =
    '<img src="a.png">'.repeat(LAYOUT_LIMITS.images.count + 2) +
    '<audio src="a.mp3"></audio>'.repeat(LAYOUT_LIMITS.media.count + 2);
  const result = await sanitizeXhtml(source, assets);
  expect(result.body.match(/<img/g)).toHaveLength(LAYOUT_LIMITS.images.count);
  expect(result.body.match(/<audio/g)).toHaveLength(LAYOUT_LIMITS.media.count);
  expect(result.unsupported).toMatchObject({ image: 2, audio: 2 });
});
it("refuses base64 expansion before accumulating or joining repeated large resources", async () => {
  const assets: MarkupAssets = {
    image: () => `data:image/png;base64,${"a".repeat(1024 * 1024)}`,
    media: () => undefined,
    css: { resolve: () => undefined },
  };
  await expect(sanitizeXhtml('<img src="a.png">'.repeat(30), assets)).rejects.toMatchObject({
    code: "EPUB_LAYOUT_LIMIT",
  });
});
it("releases the output reservation when an unusable media subtree is removed", async () => {
  const assets: MarkupAssets = {
    image: () => `data:image/png;base64,${"a".repeat(1024 * 1024)}`,
    media: () => undefined,
    css: { resolve: () => undefined },
  };
  const source =
    "<audio>" + '<img src="a.png">'.repeat(20) + "</audio>" + '<img src="a.png">'.repeat(5);
  const result = await sanitizeXhtml(source, assets);
  expect(result.body.match(/<img/g)).toHaveLength(5);
  expect(result.unsupported.audio).toBe(1);
});
it("replaces cached entries without charging their previous encoded bytes twice", () => {
  const cache = new AssetCache();
  const asset = {
    ok: true as const,
    asset: { url: "a".repeat(LAYOUT_LIMITS.cache.bytes / 3), bytes: 1, pixels: 1 },
  };
  cache.set("same", asset);
  cache.set("same", asset);
  cache.set("other", asset);
  expect(cache.get("same")).toBe(asset);
  expect(cache.get("other")).toBe(asset);
});
