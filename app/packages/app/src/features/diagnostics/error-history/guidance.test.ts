import { describe, expect, test } from "vitest";
import { guidanceActionFor } from "./guidance";

describe("guidanceActionFor", () => {
  test("prefers access re-grant over restart and retry", () => {
    expect(guidanceActionFor(["retry", "restart", "regrant", "copy"])).toBe("regrant");
  });

  test("prefers restart over retry", () => {
    expect(guidanceActionFor(["retry", "restart", "copy"])).toBe("restart");
  });

  test("offers retry for a retryable issue", () => {
    expect(guidanceActionFor(["retry", "copy"])).toBe("retry");
  });

  test("offers no guidance for copy-only issues", () => {
    expect(guidanceActionFor(["copy"])).toBeNull();
    expect(guidanceActionFor([])).toBeNull();
  });
});
