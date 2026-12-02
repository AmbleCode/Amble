import { describe, expect, test } from "vitest";
import { classifyIdentifier, readBackExpectation } from "./identifier.js";

describe("classifyIdentifier", () => {
  test.each([
    ["+48600100200", "phone"],
    ["+48 600 100 200", "phone"],
    ["(600) 100-200", "phone"],
    ["600.100.200", "phone"],
    ["(+48) 600 100 200", "phone"],
    ["48 (+600) 100 200", "username"],
    ["tek@acme.test", "email"],
    ["tek-2024", "username"],
    ["12 34", "username"],
  ])("%s is %s", (value, kind) => {
    expect(classifyIdentifier(value)).toBe(kind);
  });

  test("a phone is compared by digits, anything else by length", () => {
    expect(readBackExpectation("+48 600 100 200")).toEqual({ kind: "phone", size: 11 });
    expect(readBackExpectation("tek@acme.test")).toEqual({ kind: "email", size: 13 });
  });
});
