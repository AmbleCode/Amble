import { describe, expect, it } from "vitest";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { selectOpenDocuments } from "./select";

const file = (tabId: string, path: string): WorkspaceTab => ({
  tabId,
  createdAt: 0,
  target: { kind: "file", path },
});

describe("selectOpenDocuments", () => {
  it("keeps only file tabs, once each, in tab order", () => {
    const items = selectOpenDocuments([
      file("a", "docs/readme.md"),
      { tabId: "t", createdAt: 0, target: { kind: "terminal", terminalId: "x" } },
      file("b", "notes.txt"),
      file("c", "docs/readme.md"),
    ]);
    expect(items).toEqual([
      { tabId: "a", path: "docs/readme.md", name: "readme.md", folder: "docs" },
      { tabId: "b", path: "notes.txt", name: "notes.txt", folder: "" },
    ]);
  });

  it("returns nothing when no document is open", () => {
    expect(selectOpenDocuments([])).toEqual([]);
  });
});
