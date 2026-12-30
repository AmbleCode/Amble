import { describe, expect, it } from "vitest";
import {
  offsetForFallback,
  offsetForPlace,
  readScrollPlace,
  type SidebarScrollRow,
} from "@/components/sidebar/sidebar-scroll-place";

/** Three projects with two workspaces each, at one layout's row heights. */
function list(header: number, row: number, hidden: readonly string[] = []): SidebarScrollRow[] {
  const rows: SidebarScrollRow[] = [];
  let top = 0;
  const add = (id: string, owners: string[], height: number) => {
    if (hidden.includes(id)) return;
    rows.push({ id, owners, top, height });
    top += height;
  };
  for (const project of ["a", "b", "c"]) {
    add(project, [], header);
    add(`${project}1`, [project], row);
    add(`${project}2`, [project], row);
  }
  return rows;
}

describe("sidebar scroll place", () => {
  it("has no place to keep at the top", () => {
    expect(readScrollPlace(list(40, 40), 0)).toBeNull();
  });

  it("has no place to keep while what sits above the first row is still showing", () => {
    const rows = list(30, 40).map((row) => Object.assign(row, { top: row.top + 100 }));
    expect(readScrollPlace(rows, 60)).toBeNull();
    expect(readScrollPlace(rows, 100)).toMatchObject({ id: "a", into: 0 });
  });

  it("finds the same row at another layout's heights", () => {
    // Half way through b1 in the wide list.
    const place = readScrollPlace(list(30, 40), 110 + 30 + 20);
    expect(place).toMatchObject({ id: "b1", into: 0.5 });
    expect(offsetForPlace(list(50, 60), place!)).toBe(170 + 50 + 30);
  });

  it("shows the project heading when its row is folded away", () => {
    const place = readScrollPlace(list(30, 40), 150)!;
    const folded = list(50, 60, ["b1", "b2"]);
    expect(offsetForPlace(folded, place)).toBeNull();
    expect(offsetForFallback(folded, place)).toBe(170);
  });

  it("shows what came next when the whole project is filtered out", () => {
    const place = readScrollPlace(list(30, 40), 150)!;
    const filtered = list(50, 60, ["b", "b1", "b2"]);
    expect(offsetForFallback(filtered, place)).toBe(170);
    expect(filtered.find((row) => row.top === 170)?.id).toBe("c");
  });

  it("shows what came before when nothing follows", () => {
    const place = readScrollPlace(list(30, 40), 250)!;
    const filtered = list(50, 60, ["c", "c1", "c2"]);
    expect(offsetForFallback(filtered, place)).toBe(280);
  });
});
