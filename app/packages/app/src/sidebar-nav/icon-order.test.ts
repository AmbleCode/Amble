import { describe, expect, it } from "vitest";
import {
  applyIconOrder,
  mergeIconOrder,
  moveIcon,
  splitSidebarIconRow,
  iconFirst,
} from "./icon-order";

describe("applyIconOrder", () => {
  it("keeps the default order until the person reorders", () => {
    expect(applyIconOrder(["a", "b", "c"], [])).toEqual(["a", "b", "c"]);
  });

  it("leads with the saved order and puts a new icon after its default neighbour", () => {
    expect(applyIconOrder(["a", "b", "new", "c"], ["c", "b", "a"])).toEqual(["c", "b", "new", "a"]);
  });

  it("leaves out saved icons that are not on screen", () => {
    expect(applyIconOrder(["a", "b"], ["gone", "b", "a"])).toEqual(["b", "a"]);
  });
});

describe("mergeIconOrder", () => {
  it("keeps the place of an icon that is not on screen", () => {
    expect(mergeIconOrder(["a", "gone", "b"], ["b", "a"])).toEqual(["b", "gone", "a"]);
  });

  it("saves everything on the first reorder", () => {
    expect(mergeIconOrder([], ["b", "a"])).toEqual(["b", "a"]);
  });
});

describe("moveIcon", () => {
  it("takes the place of the icon it is dropped on", () => {
    expect(moveIcon(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveIcon(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
  });
});

describe("splitSidebarIconRow", () => {
  const row = { slot: 28, icons: 6, fixed: 1, help: true };

  it("draws everything when it fits", () => {
    expect(splitSidebarIconRow({ ...row, width: 28 * 8 })).toEqual({
      inline: 6,
      helpInline: true,
      overflow: false,
    });
  });

  it("puts Help and the last icons behind the caret, keeping Settings", () => {
    expect(splitSidebarIconRow({ ...row, width: 28 * 6 })).toEqual({
      inline: 4,
      helpInline: false,
      overflow: true,
    });
  });

  it("keeps a slot for a caret that is always there", () => {
    expect(
      splitSidebarIconRow({ ...row, help: false, width: 28 * 8, alwaysOverflow: true }),
    ).toEqual({ inline: 6, helpInline: false, overflow: true });
  });

  it("draws no icon before the row is measured", () => {
    expect(splitSidebarIconRow({ ...row, width: 0 }).inline).toBe(0);
  });
});

describe("iconFirst", () => {
  it("moves a saved icon to the front and keeps the rest in order", () => {
    expect(iconFirst(["a", "computers", "b"], "computers")).toEqual(["computers", "a", "b"]);
  });

  it("leaves an order that does not name it", () => {
    expect(iconFirst(["a", "b"], "computers")).toEqual(["a", "b"]);
    expect(iconFirst([], "computers")).toEqual([]);
  });
});
