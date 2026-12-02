import { describe, expect, it } from "vitest";
import type { OfficeBlock, OfficeDocument } from "./model";
import { marksForPage, officeFindItems, pageText, tableToTsv } from "./find";
import {
  PART_SIZE,
  blockIndexOfHeading,
  documentOutline,
  partCount,
  partOfBlock,
  slideNeedsFallbackTitle,
  slideOutline,
} from "./outline";

const blocks: OfficeBlock[] = [
  { kind: "heading", text: "Plan", level: 1 },
  { kind: "paragraph", text: "Intro text" },
  { kind: "heading", text: "  Details\n here ", level: 2 },
  { kind: "list-item", text: "one" },
  {
    kind: "table",
    rows: [
      ["Milestone", "Owner"],
      ["Proto", ""],
    ],
  },
];

describe("document outline", () => {
  it("lists headings with block ids and 0-based indentation", () => {
    expect(documentOutline(blocks)).toEqual([
      { id: "h0", label: "Plan", level: 0 },
      { id: "h2", label: "Details here", level: 1 },
    ]);
    expect(blockIndexOfHeading("h2")).toBe(2);
    expect(blockIndexOfHeading("x2")).toBeNull();
  });

  it("clamps odd levels and skips empty headings", () => {
    const odd: OfficeBlock[] = [
      { kind: "heading", text: "Deep", level: 99 },
      { kind: "heading", text: "   ", level: 1 },
      { kind: "heading", text: "Zero", level: 0 },
    ];
    expect(documentOutline(odd).map((i) => i.level)).toEqual([5, 0]);
  });
});

describe("parts", () => {
  it("splits at the 100-block bound", () => {
    expect(partCount(0)).toBe(1);
    expect(partCount(100)).toBe(1);
    expect(partCount(101)).toBe(2);
    expect(partOfBlock(99)).toBe(0);
    expect(partOfBlock(PART_SIZE)).toBe(1);
  });
});

describe("slide outline", () => {
  const pages: OfficeDocument["pages"] = [
    {
      title: "Slide 1",
      blocks: [
        { kind: "heading", text: "A useful first delivery" },
        { kind: "list-item", text: "Prototype the main workflow" },
      ],
    },
    { title: "Slide 2", blocks: [{ kind: "paragraph", text: "Only text here" }] },
    { title: "Slide 3", blocks: [] },
  ];

  it("uses the first heading as label and the next text as hint", () => {
    const items = slideOutline(pages, "Slide");
    expect(items[0]).toEqual({
      id: "0",
      label: "A useful first delivery",
      hint: "Prototype the main workflow",
    });
    expect(items[1]).toEqual({ id: "1", label: "Only text here", hint: undefined });
    expect(items[2].label).toBe("Slide 3");
    expect(slideOutline(pages, "Section")[2].label).toBe("Section 3");
  });

  it("only needs a fallback title when the slide has no heading", () => {
    expect(slideNeedsFallbackTitle(blocks)).toBe(false);
    expect(slideNeedsFallbackTitle([{ kind: "paragraph", text: "x" }])).toBe(true);
  });
});

describe("find items and copy text", () => {
  it("flattens blocks and non-empty table cells in reading order", () => {
    const items = officeFindItems([{ title: "Doc", blocks }]);
    expect(items.map((i) => i.id)).toEqual([
      "0:0",
      "0:1",
      "0:2",
      "0:3",
      "0:4:0:0",
      "0:4:0:1",
      "0:4:1:0",
    ]);
    expect(items[5].cell).toEqual({ row: 0, column: 1 });
  });

  it("builds page text with bullets and tab-separated tables", () => {
    expect(pageText(blocks)).toBe(
      "Plan\n\nIntro text\n\n  Details\n here \n\n• one\n\nMilestone\tOwner\nProto\t",
    );
  });

  it("flattens tabs and line breaks inside TSV cells", () => {
    expect(
      tableToTsv([
        ["a\tb", "c\nd"],
        ["e", "f"],
      ]),
    ).toBe("a b\tc d\ne\tf");
  });
});

describe("marksForPage", () => {
  const items = officeFindItems([
    { title: "A", blocks },
    { title: "B", blocks: [{ kind: "paragraph", text: "other" }] },
  ]);
  const match = (itemIndex: number, start: number, end: number, ordinal: number) => ({
    itemIndex,
    itemId: items[itemIndex]?.id ?? "missing",
    start,
    end,
    ordinal,
  });

  it("groups block and table-cell marks for one page and flags the current match", () => {
    const matches = [match(1, 0, 5, 0), match(5, 1, 3, 1), match(7, 0, 2, 2)];
    const marks = marksForPage(matches, items, 0, 1);
    expect(marks.blocks.get(1)).toEqual([{ start: 0, end: 5, current: false }]);
    expect(marks.cells.get(4)?.get("0:1")).toEqual([{ start: 1, end: 3, current: true }]);
    expect(marks.blocks.size).toBe(1);
    expect(marksForPage(matches, items, 1, 1).blocks.get(0)).toEqual([
      { start: 0, end: 2, current: false },
    ]);
  });

  it("ignores matches whose item no longer exists", () => {
    const marks = marksForPage([match(99, 0, 1, 0)], items, 0, 0);
    expect(marks.blocks.size).toBe(0);
    expect(marks.cells.size).toBe(0);
  });
});
