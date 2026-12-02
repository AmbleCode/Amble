import { describe, expect, it } from "vitest";
import { fileReaderKind, fileReaderName, FILE_READER_MAX_BYTES } from "./index";

describe("file reader routing", () => {
  it.each([
    ["letter.DOCX", "office"],
    ["letter.doc", "office"],
    ["letter.odt", "office"],
    ["letter.rtf", "office"],
    ["slides.ppt", "office"],
    ["slides.pptx", "office"],
    ["slides.odp", "office"],
    ["draft.pages", "apple"],
    ["slides.key", "apple"],
    ["book.epub", "ebook"],
    ["files.zip", "archive"],
    ["files.7z", "archive"],
    ["files.rar", "archive"],
    ["files.tar.gz", "archive"],
    ["files.tgz", "archive"],
  ])("routes %s", (path, kind) => expect(fileReaderKind(path)).toBe(kind));

  it("keeps existing viewers and unknown formats with their owners", () => {
    for (const path of [
      "budget.xlsx",
      "budget.numbers",
      "notes.md",
      "code.ts",
      "photo.jpg",
      "report.pdf",
      "app.exe",
    ])
      expect(fileReaderKind(path)).toBeNull();
  });

  it("recovers known format hints from generic picker names", () => {
    const mime =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document; charset=binary";
    expect(fileReaderKind("upload.bin", mime)).toBe("office");
    expect(fileReaderName("upload.bin", mime)).toBe("upload.bin.docx");
    expect(fileReaderName("book.epub", "application/zip")).toBe("book.epub");
    expect(fileReaderName("unknown.bin", "application/octet-stream")).toBe("unknown.bin");
    expect(fileReaderKind("notes.rtf", "text/rtf")).toBe("office");
    expect(FILE_READER_MAX_BYTES).toBe(16 * 1024 * 1024);
  });
});
