import { expect, test } from "vitest";
import { nonAppServiceNames } from "./preview-app-rule.js";

const names = (...entries: Array<[string, boolean?]>) =>
  [...nonAppServiceNames(entries.map(([scriptName, app]) => ({ scriptName, app })))].sort();

test("a backend beside a launcher-named app is not an app", () => {
  expect(names(["backend"], ["preview"])).toEqual(["backend"]);
  expect(names(["api"], ["web"], ["db"])).toEqual(["api", "db"]);
});

test("an explicit marker wins over the name, in both directions", () => {
  expect(names(["preview", false], ["backend"])).toEqual(["preview"]);
  expect(names(["storefront", true], ["backend"], ["preview"])).toEqual(["backend"]);
  expect(names(["admin", true], ["backend"])).toEqual(["backend"]);
});

test("a project that names no app keeps every unmarked service, as before", () => {
  expect(names(["backend"])).toEqual([]);
  expect(names(["api"], ["site"])).toEqual([]);
  expect(names(["api"], ["site", false])).toEqual(["site"]);
});
