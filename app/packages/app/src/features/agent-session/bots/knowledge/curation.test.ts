import { describe, expect, it } from "vitest";
import { curateMemories } from "./curation";

const rows = [
  { id: "a", written: true, pinned: false, archived: false },
  { id: "b", written: false, pinned: true, archived: false },
  { id: "c", written: true, pinned: false, archived: true },
];

describe("memory views", () => {
  it("counts each view, leaving archived memories out of all but their own", () => {
    expect(curateMemories(rows, (row) => row, "all").counts).toEqual({
      all: 2,
      pinned: 1,
      written: 1,
      learned: 1,
      archived: 1,
    });
  });

  it("sorts pinned first and narrows to the chosen view", () => {
    const ids = (view: Parameters<typeof curateMemories>[2]) =>
      curateMemories(rows, (row) => row, view).shown.map((row) => row.id);
    expect(ids("all")).toEqual(["b", "a"]);
    expect(ids("written")).toEqual(["a"]);
    expect(ids("learned")).toEqual(["b"]);
    expect(ids("archived")).toEqual(["c"]);
  });
});
