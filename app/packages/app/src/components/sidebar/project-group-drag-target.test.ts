import { describe, expect, it } from "vitest";
import { resolveNativeProjectDragHover } from "./project-group-drag-target";

const rects = [
  { id: "group:g", x: 0, y: 0, width: 300, height: 150 },
  { id: "project:a", x: 10, y: 40, width: 280, height: 40 },
  { id: "project:b", x: 10, y: 80, width: 280, height: 40 },
  { id: "project:c", x: 0, y: 150, width: 300, height: 50 },
];

describe("native sidebar project hit testing", () => {
  it("chooses a nested member over its containing group", () => {
    expect(resolveNativeProjectDragHover(rects, "project:c", 50, 60)).toMatchObject({
      id: "project:a",
      placement: "center",
    });
  });

  it("uses edges for insertion and the center for deliberate grouping", () => {
    expect(resolveNativeProjectDragHover(rects, "project:a", 50, 152)).toMatchObject({
      id: "project:c",
      placement: "before",
    });
    expect(resolveNativeProjectDragHover(rects, "project:a", 50, 175)).toMatchObject({
      id: "project:c",
      placement: "center",
    });
    expect(resolveNativeProjectDragHover(rects, "project:a", 50, 198)).toMatchObject({
      id: "project:c",
      placement: "after",
    });
  });

  it("does not turn a release over the source into an ancestor-group drop", () => {
    expect(resolveNativeProjectDragHover(rects, "project:a", 50, 60)).toBeNull();
  });

  it("offers the group header and ignores empty space", () => {
    expect(resolveNativeProjectDragHover(rects, "project:c", 50, 4)).toMatchObject({
      id: "group:g",
      placement: "before",
    });
    expect(resolveNativeProjectDragHover(rects, "project:c", 50, 20)).toMatchObject({
      id: "group:g",
      placement: "center",
    });
    expect(resolveNativeProjectDragHover(rects, "project:c", 50, 146)).toMatchObject({
      id: "group:g",
      placement: "after",
    });
    expect(resolveNativeProjectDragHover(rects, "project:a", 400, 20)).toBeNull();
  });

  it("splits a row in half when grouping is impossible, so every point has a line", () => {
    const cannotGroup = () => false;
    expect(resolveNativeProjectDragHover(rects, "project:a", 50, 174, cannotGroup)).toMatchObject({
      id: "project:c",
      placement: "before",
    });
    expect(resolveNativeProjectDragHover(rects, "project:a", 50, 176, cannotGroup)).toMatchObject({
      id: "project:c",
      placement: "after",
    });
  });
});
