import { describe, expect, it } from "vitest";
import { READER_WIDE_MIN_WIDTH, readerLayoutTier } from "./layout";
import { readerKeyAction } from "./keys";

describe("readerKeyAction", () => {
  it("opens find with Ctrl or Cmd+F, even from a text field", () => {
    expect(readerKeyAction({ key: "f", ctrlKey: true })).toBe("find");
    expect(readerKeyAction({ key: "F", metaKey: true })).toBe("find");
    expect(readerKeyAction({ key: "f", ctrlKey: true, editable: true })).toBe("find");
    expect(readerKeyAction({ key: "f", ctrlKey: true, altKey: true })).toBeNull();
  });

  it("maps reader navigation keys", () => {
    expect(readerKeyAction({ key: "[" })).toBe("previous-unit");
    expect(readerKeyAction({ key: "ArrowLeft" })).toBe("previous-unit");
    expect(readerKeyAction({ key: "]" })).toBe("next-unit");
    expect(readerKeyAction({ key: "ArrowRight" })).toBe("next-unit");
    expect(readerKeyAction({ key: "Home" })).toBe("first-unit");
    expect(readerKeyAction({ key: "End" })).toBe("last-unit");
    expect(readerKeyAction({ key: "PageUp" })).toBe("previous-page");
    expect(readerKeyAction({ key: "PageDown" })).toBe("next-page");
    expect(readerKeyAction({ key: "Escape" })).toBe("close");
  });

  it("gives text-entry targets only Escape and find", () => {
    for (const key of ["[", "]", "ArrowLeft", "Home", "End", "PageDown"])
      expect(readerKeyAction({ key, editable: true })).toBeNull();
    expect(readerKeyAction({ key: "Escape", editable: true })).toBe("close");
  });

  it("ignores modified keys so browser and interface-zoom shortcuts are untouched", () => {
    expect(readerKeyAction({ key: "+", ctrlKey: true })).toBeNull();
    expect(readerKeyAction({ key: "-", metaKey: true })).toBeNull();
    expect(readerKeyAction({ key: "0", ctrlKey: true })).toBeNull();
    expect(readerKeyAction({ key: "ArrowLeft", altKey: true })).toBeNull();
    expect(readerKeyAction({ key: "]", ctrlKey: true })).toBeNull();
  });
});

describe("readerLayoutTier", () => {
  it("uses the pane width with a 700 px threshold", () => {
    expect(READER_WIDE_MIN_WIDTH).toBe(700);
    expect(readerLayoutTier(699)).toBe("compact");
    expect(readerLayoutTier(700)).toBe("wide");
    expect(readerLayoutTier(0)).toBe("compact");
  });
});
