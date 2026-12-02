import { expect, test } from "vitest";
import { isUnreachableLocalPreviewError as check } from "./unreachable-preview-error";

test("only a refused or dropped local connection swaps the pane for the start screen", () => {
  expect(check("ERR_CONNECTION_REFUSED: http://localhost:61789/dots")).toBe(true);
  expect(check("ERR_CONNECTION_RESET: http://127.0.0.1:3000/")).toBe(true);
  expect(check("ERR_CONNECTION_REFUSED: https://example.com/")).toBe(false);
  expect(check("ERR_NAME_NOT_RESOLVED: http://localhost:3000/")).toBe(false);
  expect(check(null)).toBe(false);
});
