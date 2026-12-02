import { describe, expect, it } from "vitest";
import { emptyFileSelection, selectFile } from "./index";

const files = ["src/a.ts", "src/b.ts", "README.md", "z.txt"];

describe("Files selection", () => {
  it.each([{ ctrlKey: true }, { metaKey: true }])(
    "adds and toggles individual files with %o",
    (modifier) => {
      let selection = selectFile(emptyFileSelection(), files[0], files, {});
      expect(selection.active).toBe(false);
      selection = selectFile(selection, files[2], files, modifier);
      expect([...selection.paths]).toEqual([files[0], files[2]]);
      expect(selection.active).toBe(true);
      selection = selectFile(selection, files[0], files, modifier);
      expect([...selection.paths]).toEqual([files[2]]);
    },
  );

  it("extends and shrinks a range from the original anchor in visible order", () => {
    let selection = selectFile(emptyFileSelection(), files[3], files, {});
    selection = selectFile(selection, files[0], files, { shiftKey: true });
    expect([...selection.paths]).toEqual(files);
    selection = selectFile(selection, files[2], files, { shiftKey: true });
    expect([...selection.paths]).toEqual(files.slice(2));
    expect(selection.anchor).toBe(files[3]);
  });

  it("adds a range without discarding other selected files", () => {
    let selection = selectFile(emptyFileSelection(), files[0], files, {});
    selection = selectFile(selection, files[2], files, { ctrlKey: true });
    selection = selectFile(selection, files[3], files, { ctrlKey: true, shiftKey: true });
    expect([...selection.paths]).toEqual([files[0], files[2], files[3]]);
  });

  it("selects just the target when the range anchor has disappeared", () => {
    const selection = { ...emptyFileSelection(), anchor: "removed.ts" };
    expect([...selectFile(selection, files[1], files, { shiftKey: true }).paths]).toEqual([
      files[1],
    ]);
  });

  it("plain clicks reset modifier selection and resume opening", () => {
    const selected = selectFile(emptyFileSelection(), files[0], files, { ctrlKey: true });
    const next = selectFile(selected, files[1], files, {});
    expect([...next.paths]).toEqual([files[1]]);
    expect(next.active).toBe(false);
  });

  it("selection mode toggles files without keyboard modifiers", () => {
    let selection = { ...emptyFileSelection(), active: true, selectMode: true };
    selection = selectFile(selection, files[0], files, {});
    selection = selectFile(selection, files[1], files, {});
    expect([...selection.paths]).toEqual(files.slice(0, 2));
    expect(selection.active).toBe(true);
  });
});
