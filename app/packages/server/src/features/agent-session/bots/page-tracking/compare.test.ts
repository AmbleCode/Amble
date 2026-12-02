import { describe, expect, test } from "vitest";
import { compareTrackedPage, TRACKED_PAGE_MAX_CHARS } from "./compare.js";

describe("compareTrackedPage", () => {
  test("the first check saves a baseline and reports no change", () => {
    const result = compareTrackedPage(null, "Jobs\nSiemens AI");
    expect(result).toMatchObject({ change: "baseline", summary: "", count: "", truncated: false });
    expect(result.state.lines).toEqual(["Jobs", "Siemens AI"]);
    expect(result.state.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  test("identical text, even with different whitespace, is unchanged", () => {
    const first = compareTrackedPage(null, "Price:  $10\n\nIn stock");
    expect(compareTrackedPage(first.state, "Price: $10\nIn  stock ").change).toBe("unchanged");
  });

  test("only a relative time changing is quiet and still advances the baseline", () => {
    const first = compareTrackedPage(null, "Show HN\n3 points by ada 58 minutes ago");
    const second = compareTrackedPage(first.state, "Show HN\n3 points by ada 1 hour ago");
    expect(second.change).toBe("quiet");
    expect(second.summary).toBe("");
    expect(second.state.lines).toEqual(["Show HN", "3 points by ada 1 hour ago"]);
  });

  test("a changed price is an update, a new line is added and a gone line is removed", () => {
    const first = compareTrackedPage(null, "Shop\nPrice: $399.99\nBlue");
    const second = compareTrackedPage(first.state, "Shop\nPrice: $279.99\nRed");
    expect(second.change).toBe("changed");
    expect(second.diff).toEqual({
      added: ["Red"],
      updated: ["Price: $279.99"],
      removed: ["Blue"],
    });
    expect(second.count).toBe("3 lines changed (1 new, 1 updated, 1 removed)");
    expect(second.summary).toContain("Updated:\n• Price: $279.99");
  });

  test("a change back to an earlier state is still a change", () => {
    const a = compareTrackedPage(null, "Open");
    const b = compareTrackedPage(a.state, "Closed");
    expect(compareTrackedPage(b.state, "Open").change).toBe("changed");
  });

  test("text over the bound is cut before comparing and says so", () => {
    const long = "x ".repeat(TRACKED_PAGE_MAX_CHARS);
    const result = compareTrackedPage(null, long);
    expect(result.truncated).toBe(true);
    expect(compareTrackedPage(result.state, long).change).toBe("unchanged");
  });

  test("saved state is bounded to 2000 lines of 300 characters", () => {
    const text = Array.from({ length: 3000 }, (_, i) => `line ${i} ${"y".repeat(400)}`).join("\n");
    const { state } = compareTrackedPage(null, text);
    expect(state.lines.length).toBeLessThanOrEqual(2000);
    expect(Math.max(...state.lines.map((line) => line.length))).toBeLessThanOrEqual(300);
  });
});
