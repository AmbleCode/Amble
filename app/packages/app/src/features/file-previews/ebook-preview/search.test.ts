import { describe, expect, it, vi } from "vitest";
import { chapterMarks, chapterSearchSource } from "./search";
import { scanSource } from "@/features/file-previews/reader-chrome";
import type { EbookChapter } from "./model";

const chapter = (id: string, text: string): EbookChapter => ({
  id,
  path: id,
  label: id,
  mediaType: "application/xhtml+xml",
  rendition: "reflowable",
  source: vi.fn(async () => `<html><body><p>${text}</p></body></html>`),
  read: vi.fn(async () => [{ kind: "paragraph" as const, text }]),
});
describe("EPUB user-initiated search", () => {
  it("reads lazily in supplied spine order and marks original offsets", async () => {
    const chapters = [chapter("second", "Café"), chapter("first", "cafe again")];
    const source = chapterSearchSource(chapters);
    expect(chapters[0].read).not.toHaveBeenCalled();
    const scan = await scanSource(source, "cafe");
    expect(scan.matches.map((match) => match.itemId)).toEqual(["second", "first"]);
    expect(scan.matches[0]).toMatchObject({ start: 0, end: 4 });
  });
  it("does not read after cancellation or beyond the result cap", async () => {
    const chapters = [chapter("a", "needle"), chapter("b", "needle"), chapter("c", "needle")];
    const controller = new AbortController();
    controller.abort();
    await scanSource(chapterSearchSource(chapters), "needle", { signal: controller.signal });
    expect(chapters[0].read).not.toHaveBeenCalled();
    const scan = await scanSource(chapterSearchSource(chapters), "needle", { limit: 1 });
    expect(scan.matches).toHaveLength(1);
    expect(scan.limited).toBe(true);
    expect(chapters[2].read).not.toHaveBeenCalled();
  });
  it("maps cross-block offsets without highlighting inserted separators or another chapter", () => {
    const blocks = [
      { kind: "paragraph" as const, text: "one" },
      { kind: "paragraph" as const, text: "two" },
    ];
    const matches = [
      { itemIndex: 0, itemId: "a", start: 2, end: 6, ordinal: 0 },
      { itemIndex: 1, itemId: "b", start: 0, end: 3, ordinal: 1 },
    ];
    expect(chapterMarks(blocks, matches, "a", 0)).toEqual([
      [{ start: 2, end: 3, current: true }],
      [{ start: 0, end: 2, current: true }],
    ]);
  });
  it("reports chapter read failure rather than an empty successful search", async () => {
    const broken = chapter("a", "");
    vi.mocked(broken.read).mockRejectedValue(new Error("bad chapter"));
    await expect(scanSource(chapterSearchSource([broken]), "x")).rejects.toThrow("bad chapter");
  });
});
