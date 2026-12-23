import { describe, expect, it } from "vitest";
import {
  isLongPaste,
  LONG_PASTE_CHARACTERS,
  nextPastedTextName,
  pastedTextFor,
  rememberPastedText,
} from "./long-paste";

describe("long paste", () => {
  it("attaches from the threshold and leaves shorter or blank text in the box", () => {
    expect(isLongPaste("a".repeat(LONG_PASTE_CHARACTERS - 1))).toBe(false);
    expect(isLongPaste("a".repeat(LONG_PASTE_CHARACTERS))).toBe(true);
    expect(isLongPaste(" \n".repeat(LONG_PASTE_CHARACTERS))).toBe(false);
  });

  it("numbers each further paste with the first free name", () => {
    expect(nextPastedTextName([])).toBe("Pasted text.txt");
    expect(nextPastedTextName(["notes.txt", "Pasted text.txt"])).toBe("Pasted text 2.txt");
    expect(nextPastedTextName(["Pasted text 2.txt"])).toBe("Pasted text.txt");
  });

  it("keeps the words of an uploaded paste", () => {
    rememberPastedText("upload-1", "the words");
    expect(pastedTextFor("upload-1")).toBe("the words");
    expect(pastedTextFor("upload-2")).toBeUndefined();
  });
});
