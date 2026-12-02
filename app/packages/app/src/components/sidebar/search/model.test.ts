import { describe, expect, test } from "vitest";
import type { SidebarSearchGroup, SidebarSearchRow } from "./model";
import { groupSidebarSearchRows, rankSidebarSearchRows } from "./model";

function groupShapes(groups: readonly SidebarSearchGroup[]): Array<[string, string[]]> {
  const shapes: Array<[string, string[]]> = [];
  for (const group of groups) shapes.push([group.id, group.rows.map((entry) => entry.id)]);
  return shapes;
}

const StubIcon = (() => null) as unknown as SidebarSearchRow["icon"];

function row(
  id: string,
  group: SidebarSearchRow["group"],
  title: string,
  extra: Partial<SidebarSearchRow> = {},
): SidebarSearchRow {
  return { id, group, title, icon: StubIcon, run: () => {}, ...extra };
}

describe("rankSidebarSearchRows", () => {
  test("returns nothing for a blank query", () => {
    const rows = [row("a", "projects", "Harbor")];
    expect(rankSidebarSearchRows(rows, "")).toEqual([]);
    expect(rankSidebarSearchRows(rows, "   ")).toEqual([]);
  });

  test("matches title, subtitle and hidden keywords case-insensitively", () => {
    const rows = [
      row("harbor", "projects", "Harbor", { subtitle: "Studio Mac" }),
      row("fleet", "chats", "Field Notes", { keywords: ["harbor"] }),
    ];
    expect(rankSidebarSearchRows(rows, "HARBOR").map((entry) => entry.id)).toEqual([
      "harbor",
      "fleet",
    ]);
    expect(rankSidebarSearchRows(rows, "studio").map((entry) => entry.id)).toEqual(["harbor"]);
  });

  test("a visible match outranks a hidden keyword match however exact the keyword is", () => {
    const rows = [
      row("keyword", "chats", "Field Notes", { keywords: ["theme"] }),
      row("visible", "settings", "Theme"),
    ];
    expect(rankSidebarSearchRows(rows, "theme").map((entry) => entry.id)).toEqual([
      "visible",
      "keyword",
    ]);
  });

  test("every query token must match, so a stray word drops the row", () => {
    const rows = [row("harbor", "projects", "Harbor", { subtitle: "Studio Mac" })];
    expect(rankSidebarSearchRows(rows, "harbor missing")).toEqual([]);
    expect(rankSidebarSearchRows(rows, "mac harbor").map((entry) => entry.id)).toEqual(["harbor"]);
  });

  test("ties keep the caller's order", () => {
    const rows = [row("first", "projects", "Atlas Tools"), row("second", "projects", "Atlas Labs")];
    expect(rankSidebarSearchRows(rows, "atlas").map((entry) => entry.id)).toEqual([
      "first",
      "second",
    ]);
  });
});

describe("groupSidebarSearchRows", () => {
  test("groups in display order and drops empty groups", () => {
    const rows = [
      row("settings", "settings", "Theme"),
      row("project", "projects", "Harbor"),
      row("library", "goTo", "Library"),
    ];
    expect(groupShapes(groupSidebarSearchRows(rows))).toEqual([
      ["goTo", ["library"]],
      ["projects", ["project"]],
      ["settings", ["settings"]],
    ]);
  });
});
