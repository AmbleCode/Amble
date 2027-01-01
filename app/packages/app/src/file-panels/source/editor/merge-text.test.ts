import { describe, expect, test } from "vitest";
import { mergeText } from "./merge-text";

describe("mergeText", () => {
  test("keeps changes made on different lines", () => {
    expect(mergeText("a\nb\nc\n", "A\nb\nc\n", "a\nb\nC\n")).toBe("A\nb\nC\n");
    expect(mergeText("a\r\nb\r\nc", "a\r\nb\r\nc\r\nd", "x\r\na\r\nb\r\nc")).toBe(
      "x\r\na\r\nb\r\nc\r\nd",
    );
  });

  test("counts a change both sides made once", () => {
    expect(mergeText("a\nb\n", "a\nB\n", "a\nB\n")).toBe("a\nB\n");
  });

  test("refuses changes to the same or neighbouring lines", () => {
    expect(mergeText("a\nb\nc\n", "a\nmine\nc\n", "a\ntheirs\nc\n")).toBeNull();
    expect(mergeText("a\nb\n", "A\nb\n", "a\nB\n")).toBeNull();
  });
});
