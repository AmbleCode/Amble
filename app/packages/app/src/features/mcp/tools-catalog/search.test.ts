import { expect, test } from "vitest";
import { matchesCatalogSearch } from "./search";

test("catalog search normalizes compatibility text and requires every token across fields", () => {
  const fields = ["ＧｉｔＨｕｂ", null, "Pull requests and issues", undefined];
  expect(matchesCatalogSearch("  GITHUB\tissues  ", fields)).toBe(true);
  expect(matchesCatalogSearch("github board", fields)).toBe(false);
  expect(matchesCatalogSearch("\u00a0\n", [])).toBe(true);
  expect(matchesCatalogSearch("jira", [null, undefined])).toBe(false);
});
