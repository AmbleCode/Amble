import { expect, it, vi } from "vitest";
import { AssetBroker, AssetCache } from "./assets";
import { disposePublicationLayout, layoutChapter, renderChapterLayout } from "./render";
import { openEbook, type EbookModel, type EbookPackage, type EbookChapter } from "../model";
import { ebookFixture } from "../fixtures";

const chapter = (source: () => Promise<string>): EbookChapter => ({
  id: "one",
  path: "one.xhtml",
  label: "One",
  mediaType: "application/xhtml+xml",
  rendition: "reflowable",
  source,
  read: async () => [],
});
const publication = (read?: () => Promise<Uint8Array>): EbookPackage => ({
  identifier: "",
  rendition: "reflowable",
  resolve: (_base, href) => href,
  resource: (path) => (read ? { path, mediaType: "image/png", size: 1, read } : undefined),
});
it("stops before chapter and asset work if already cancelled", async () => {
  const source = vi.fn(async () => "<p>x</p>");
  const controller = new AbortController();
  controller.abort();
  await expect(
    renderChapterLayout(publication(), chapter(source), new AssetCache(), {
      signal: controller.signal,
    }),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(source).not.toHaveBeenCalled();
  await expect(openEbook(ebookFixture(), { signal: controller.signal })).rejects.toMatchObject({
    name: "AbortError",
  });
});
it("stops after a pending source resolves and does not discover or read its resources", async () => {
  let finish!: (value: string) => void;
  const source = () =>
    new Promise<string>((resolve) => {
      finish = resolve;
    });
  const read = vi.fn(async () => new Uint8Array([0]));
  const controller = new AbortController();
  const promise = renderChapterLayout(publication(read), chapter(source), new AssetCache(), {
    signal: controller.signal,
  });
  controller.abort();
  finish('<img src="a.png">');
  await expect(promise).rejects.toMatchObject({ name: "AbortError" });
  expect(read).not.toHaveBeenCalled();
});
it("aborts an asset phase without admitting or negatively caching late bytes", async () => {
  let finish!: (value: Uint8Array) => void;
  const read = () =>
    new Promise<Uint8Array>((resolve) => {
      finish = resolve;
    });
  const cache = new AssetCache();
  const controller = new AbortController();
  const broker = new AssetBroker(publication(read), cache, { signal: controller.signal });
  broker.want("a.png", "image");
  const pending = broker.prepare();
  controller.abort();
  finish(new Uint8Array([0]));
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(broker.get("a.png", "image")).toBeUndefined();
  expect(cache.get("image:a.png")).toBeUndefined();
  expect(broker.denied).toEqual({});
});
it("an obsolete failure does not erase a newer chapter job, and disposal cancels the new job", async () => {
  const completions: Array<(value: string) => void> = [];
  const c = chapter(() => new Promise((resolve) => completions.push(resolve)));
  const model: EbookModel = { title: "", author: "", chapters: [c], publication: publication() };
  const a = new AbortController(),
    b = new AbortController();
  const first = layoutChapter(model, c, { signal: a.signal });
  const currentActivity = { signal: b.signal };
  const second = layoutChapter(model, c, currentActivity);
  a.abort();
  completions[0]("<p>old</p>");
  await expect(first).rejects.toMatchObject({ name: "AbortError" });
  expect(layoutChapter(model, c, currentActivity)).toBe(second);
  disposePublicationLayout(model);
  completions[1]("<p>new</p>");
  await expect(second).rejects.toMatchObject({ name: "AbortError" });
});
