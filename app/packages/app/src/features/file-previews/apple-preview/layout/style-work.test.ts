import { expect, test, vi } from "vitest";
import { PagesDocument, RawMessage, TextStorage, StyleHandle, tswpSchema } from "cupertino-files";
import { AppleTextWork, renderStorage } from "./text";
import { characterCss, escapeHtml } from "./styles";

function manyRuns(count = 10000) {
  const document = PagesDocument.blank();
  document.body.setText("x".repeat(count) + "\n");
  const sheet = document.body.sheet()!;
  const bold = sheet.createCharacterStyle({
    character: { bold: true, fontColor: { r: 0.1, g: 0.2, b: 0.3 } },
  });
  const italic = sheet.createCharacterStyle({ character: { italic: true, bold: false } });
  const table = RawMessage.create();
  for (let index = 0; index < count; index++) {
    const entry = RawMessage.create(),
      reference = RawMessage.create();
    entry.setVarint(tswpSchema.ENTRY_CHARACTER_INDEX, index);
    reference.setVarint(1, index % 2 ? italic : bold);
    entry.setMessage(tswpSchema.ENTRY_OBJECT, reference);
    table.addMessage(tswpSchema.ATTR_TABLE_ENTRIES, entry);
  }
  document.body.object.message.setMessage(tswpSchema.Storage.TABLE_CHAR_STYLE, table);
  return document;
}
test("10,000 actual contiguous style runs render in linear cursor work without per-span public rescans", () => {
  const document = manyRuns();
  const work = new AppleTextWork(document.store);
  const scan = vi.spyOn(TextStorage.prototype, "characterFormattingAt").mockImplementation(() => {
    throw new Error("Per-span rescan forbidden");
  });
  const directionScan = vi
    .spyOn(TextStorage.prototype, "paragraphDirection")
    .mockImplementation(() => {
      throw new Error("Repeated paragraph scan forbidden");
    });
  try {
    const html = renderStorage(document.body, () => "", 0, undefined, work);
    expect(html.match(/<span /g)).toHaveLength(10000);
    expect(html).toContain("font-weight:bold");
    expect(html).toContain("font-style:italic");
    expect(work.stats()).toMatchObject({ preparedStorages: 1, spans: 10000 });
    expect(work.stats().steps).toBeLessThanOrEqual(200000);
    expect(work.stats().cursorVisits).toBeLessThanOrEqual(10000);
    expect(scan).not.toHaveBeenCalled();
    expect(directionScan).not.toHaveBeenCalled();
  } finally {
    scan.mockRestore();
    directionScan.mockRestore();
  }
});
test("cached reuse pays real rendering work and shares the same document denial budget", () => {
  const document = manyRuns(1000);
  const work = new AppleTextWork(document.store);
  const storageRead = vi.spyOn(TextStorage.prototype, "characterStyleRuns");
  try {
    const first = renderStorage(document.body, () => "", 0, undefined, work),
      prepared = work.stats();
    const second = renderStorage(
      new TextStorage(document.store, document.body.object),
      () => "",
      0,
      undefined,
      work,
    );
    expect(second).toBe(first);
    expect(storageRead).toHaveBeenCalledTimes(1);
    expect(work.stats().preparedStorages).toBe(1);
    expect(work.stats().indexEntries).toBe(prepared.indexEntries);
    expect(work.stats().inheritance).toBe(prepared.inheritance);
    expect(work.stats().spans).toBe(2000);
    expect(work.stats().steps).toBeGreaterThan(prepared.steps);
    expect(() => {
      for (let repeat = 0; repeat < 40; repeat++)
        renderStorage(document.body, () => "", 0, undefined, work);
    }).toThrowError(expect.objectContaining({ code: "APPLE_TOO_LARGE" }));
  } finally {
    storageRead.mockRestore();
  }
});
test("source-bound style cache preserves paragraph/inherited/character precedence and explicit clearing", () => {
  const document = manyRuns(4),
    storage = document.body,
    paragraph = storage.paragraphs()[0];
  const expected = Array.from({ length: 4 }, (_, index) =>
    escapeHtml(
      characterCss(
        Object.assign(
          {},
          new StyleHandle(document.store, document.object(paragraph.styleId!)!).resolved()
            .character,
          storage.characterFormattingAt(index),
        ),
      ),
    ),
  );
  const html = renderStorage(storage, () => "");
  for (const css of expected) expect(html).toContain(`<span style="${css}">x</span>`);
  const work = new AppleTextWork(document.store);
  renderStorage(storage, () => "", 0, undefined, work);
  const other = PagesDocument.blank();
  other.body.setText("Other source\n");
  expect(() => renderStorage(other.body, () => "", 0, undefined, work)).toThrowError(
    expect.objectContaining({ code: "APPLE_LOAD_FAILED" }),
  );
});
test("sliced paragraph/direction rendering uses preindexed positions with the original bidi semantics", () => {
  const document = PagesDocument.blank();
  document.body.setText("first\nsecond\nthird\n");
  document.body.setParagraphDirection(0, "ltr");
  document.body.setParagraphDirection(1, "rtl");
  const work = new AppleTextWork(document.store);
  const html = renderStorage(document.body, () => "", 6, 12, work);
  expect(html).toContain('<p dir="rtl"');
  expect(html).toContain("second");
  expect(html).not.toContain("first");
  expect(html).not.toContain("third");
  const controller = new AbortController();
  controller.abort();
  expect(() =>
    renderStorage(
      document.body,
      () => "",
      0,
      undefined,
      new AppleTextWork(document.store, controller.signal),
    ),
  ).toThrowError(expect.objectContaining({ name: "AbortError" }));
});
test("a sliced range starts its bidi lookup at the paragraph origin, not the slice offset", () => {
  const document = PagesDocument.blank();
  document.body.setText("first\nsecond\n");
  document.body.setParagraphDirection(0, "ltr");
  document.body.setParagraphDirection(1, "ltr");
  const table = document.body.object.message.getMessage(tswpSchema.Storage.TABLE_PARA_BIDI)!;
  const entry = RawMessage.create();
  entry.setVarint(tswpSchema.ENTRY_CHARACTER_INDEX, 9);
  entry.setVarint(tswpSchema.ENTRY_PARA_FIRST, 1);
  entry.setVarint(tswpSchema.ENTRY_PARA_SECOND, 0);
  table.addMessage(tswpSchema.ATTR_TABLE_ENTRIES, entry);
  expect(document.body.paragraphDirection(1)).toBe("ltr");
  expect(renderStorage(document.body, () => "", 10, 12)).toContain('<p dir="ltr"');
});
test("inherited formatting is resolved once with nearest override winning and every parent lookup charged", () => {
  const document = PagesDocument.blank();
  const sheet = document.body.sheet()!;
  const parent = sheet.createCharacterStyle({ character: { bold: true, fontSize: 18 } });
  const child = sheet.createCharacterStyle({
    basedOn: parent,
    character: { italic: true, bold: false },
  });
  const work = new AppleTextWork(document.store);
  const scan = vi.spyOn(StyleHandle.prototype, "parent");
  try {
    expect(work.resolve(child).character).toMatchObject({
      bold: false,
      italic: true,
      fontSize: 18,
    });
    const measured = work.stats(),
      calls = scan.mock.calls.length;
    expect(measured.inheritance).toBeGreaterThanOrEqual(4);
    expect(calls).toBe(2);
    expect(work.resolve(child).character).toMatchObject({
      bold: false,
      italic: true,
      fontSize: 18,
    });
    expect(scan).toHaveBeenCalledTimes(calls);
    expect(work.stats().inheritance).toBe(measured.inheritance);
    expect(work.stats().lookups).toBe(measured.lookups + 1);
  } finally {
    scan.mockRestore();
  }
});
