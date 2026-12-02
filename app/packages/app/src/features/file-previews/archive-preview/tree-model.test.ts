import { describe, expect, it } from "vitest";
import type { ArchiveMember } from "./archive-core";
import {
  buildTree,
  fileRows,
  parentPath,
  siblingFile,
  treeKeyEffect,
  visibleRows,
} from "./tree-model";
import {
  extensionOf,
  firstPreviewable,
  isPreviewablePath,
  memberKind,
  sizeLabel,
  summarizeArchive,
} from "./summary";

const member = (path: string, size = 10, directory = false): ArchiveMember => ({
  path,
  size,
  directory,
  read: async () => new Uint8Array(),
});
const members = [
  member("zebra.txt", 5),
  member("docs/", 0, true),
  member("docs/guide.md", 40),
  member("docs/img/logo.png", 90),
  member("docs/img/", 0, true),
  member("a10.txt", 1),
  member("a2.txt", 2),
  member("data.bin", 700),
];

describe("buildTree", () => {
  it("orders folders before files with natural name order and implicit parents", () => {
    const rows = buildTree(members.map((m) => ({ ...m, path: m.path.replace(/\/$/, "") })));
    expect(rows.map((r) => `${r.depth}:${r.path}`)).toEqual([
      "0:docs",
      "1:docs/img",
      "2:docs/img/logo.png",
      "1:docs/guide.md",
      "0:a2.txt",
      "0:a10.txt",
      "0:data.bin",
      "0:zebra.txt",
    ]);
  });

  it("counts direct children of folders", () => {
    const rows = buildTree(members.map((m) => ({ ...m, path: m.path.replace(/\/$/, "") })));
    expect(rows.find((r) => r.path === "docs")?.childCount).toBe(2);
    expect(rows.find((r) => r.path === "docs/img")?.childCount).toBe(1);
    expect(rows.find((r) => r.path === "zebra.txt")?.childCount).toBe(0);
  });

  it("keeps ancestors of matches and marks the matching name, folding case and accents", () => {
    const rows = buildTree(
      [member("docs/Résumé.md"), member("docs/other.txt"), member("x.bin")],
      "resume",
    );
    expect(rows.map((r) => r.path)).toEqual(["docs", "docs/Résumé.md"]);
    const row = rows[1];
    expect(row.marks).toEqual([{ start: 0, length: 6 }]);
    expect(row.name.slice(row.marks[0].start, row.marks[0].start + row.marks[0].length)).toBe(
      "Résumé",
    );
  });
});

describe("visibleRows", () => {
  const rows = buildTree([member("docs/a.txt"), member("docs/img/b.png"), member("c.txt")]);

  it("hides rows under collapsed folders but not while filtering", () => {
    expect(visibleRows(rows, new Set(["docs"]), false).map((r) => r.path)).toEqual([
      "docs",
      "c.txt",
    ]);
    expect(visibleRows(rows, new Set(["docs"]), true)).toHaveLength(rows.length);
    expect(visibleRows(rows, new Set(), false)).toHaveLength(rows.length);
  });

  it("does not treat a similarly named sibling as a descendant", () => {
    const tree = buildTree([member("docs/a.txt"), member("docs-old/b.txt")]);
    expect(visibleRows(tree, new Set(["docs"]), false).map((r) => r.path)).toEqual([
      "docs",
      "docs-old",
      "docs-old/b.txt",
    ]);
  });
});

describe("treeKeyEffect", () => {
  const rows = buildTree([member("docs/a.txt"), member("docs/img/b.png"), member("c.txt")]);
  const none = new Set<string>();

  it("moves with the arrow, Home and End keys", () => {
    expect(treeKeyEffect(rows, undefined, none, "ArrowDown")).toEqual({
      type: "focus",
      path: "docs",
    });
    expect(treeKeyEffect(rows, "docs", none, "ArrowDown")).toEqual({
      type: "focus",
      path: "docs/img",
    });
    expect(treeKeyEffect(rows, "docs", none, "ArrowUp")).toBeNull();
    expect(treeKeyEffect(rows, "c.txt", none, "ArrowDown")).toBeNull();
    expect(treeKeyEffect(rows, "docs/a.txt", none, "Home")).toEqual({
      type: "focus",
      path: "docs",
    });
    expect(treeKeyEffect(rows, "docs", none, "End")).toEqual({ type: "focus", path: "c.txt" });
  });

  it("expands, enters, collapses and climbs with Right and Left", () => {
    expect(treeKeyEffect(rows, "docs", new Set(["docs"]), "ArrowRight")).toEqual({
      type: "toggle",
      path: "docs",
      expand: true,
    });
    expect(treeKeyEffect(rows, "docs", none, "ArrowRight")).toEqual({
      type: "focus",
      path: "docs/img",
    });
    expect(treeKeyEffect(rows, "c.txt", none, "ArrowRight")).toBeNull();
    expect(treeKeyEffect(rows, "docs", none, "ArrowLeft")).toEqual({
      type: "toggle",
      path: "docs",
      expand: false,
    });
    expect(treeKeyEffect(rows, "docs/a.txt", none, "ArrowLeft")).toEqual({
      type: "focus",
      path: "docs",
    });
    expect(treeKeyEffect(rows, "c.txt", none, "ArrowLeft")).toBeNull();
  });

  it("does nothing for an empty list", () => {
    expect(treeKeyEffect([], undefined, none, "ArrowDown")).toBeNull();
  });
});

describe("file stepping and paths", () => {
  const rows = buildTree([member("docs/a.txt"), member("docs/b.txt"), member("c.txt")]);

  it("steps through files only, in tree order", () => {
    expect(fileRows(rows).map((r) => r.path)).toEqual(["docs/a.txt", "docs/b.txt", "c.txt"]);
    expect(siblingFile(rows, "docs/a.txt", 1)?.path).toBe("docs/b.txt");
    expect(siblingFile(rows, "docs/b.txt", 1)?.path).toBe("c.txt");
    expect(siblingFile(rows, "c.txt", 1)).toBeNull();
    expect(siblingFile(rows, "docs/a.txt", -1)).toBeNull();
    expect(siblingFile(rows, "missing", 1)).toBeNull();
  });

  it("finds parent paths", () => {
    expect(parentPath("a/b/c.txt")).toBe("a/b");
    expect(parentPath("c.txt")).toBeNull();
  });
});

describe("summary", () => {
  it("classifies previewable members like the member preview does", () => {
    expect(memberKind("a/b.PNG")).toBe("image");
    expect(memberKind("a/readme.md")).toBe("text");
    expect(memberKind("a/data.bin")).toBe("other");
    expect(isPreviewablePath("x.yaml")).toBe(true);
    expect(extensionOf("a/b/.hidden")).toBe("");
    expect(extensionOf("a/Report.TXT")).toBe("txt");
  });

  it("picks the first previewable file and totals types and sizes", () => {
    expect(firstPreviewable(members)?.path).toBe("zebra.txt");
    expect(firstPreviewable([member("data.bin"), member("x/", 0, true)])).toBeUndefined();
    const summary = summarizeArchive(members);
    expect(summary).toMatchObject({
      files: 6,
      folders: 2,
      expanded: 5 + 40 + 90 + 1 + 2 + 700,
      previewable: 5,
    });
    expect(summary.types[0]).toEqual({ label: "txt", count: 3 });
    expect(summary.largest.map((l) => l.path)).toEqual([
      "data.bin",
      "docs/img/logo.png",
      "docs/guide.md",
    ]);
  });

  it("formats sizes like the existing header", () => {
    expect(sizeLabel(83)).toBe("83 B");
    expect(sizeLabel(2048)).toBe("2.0 KiB");
    expect(sizeLabel(3 * 1048576)).toBe("3.0 MiB");
  });
});
