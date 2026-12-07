import { describe, expect, it } from "vitest";
import { rememberEditPlace, rowAfter, takeEditPlace } from "./edit-place";

describe("edit place", () => {
  const rows = [{ id: "one" }, { id: "two" }, { id: "three" }];

  it("names the row an edited message goes back in front of", () => {
    expect(rowAfter(rows, "two")).toBe("three");
    expect(rowAfter(rows, "three")).toBeUndefined();
    expect(rowAfter(rows, "gone")).toBeUndefined();
  });

  it("gives the place once, to the conversation it was taken from", () => {
    rememberEditPlace("host", "agent", "three");
    expect(takeEditPlace("host", "other")).toBeUndefined();
    expect(takeEditPlace("host", "agent")).toBe("three");
    expect(takeEditPlace("host", "agent")).toBeUndefined();
  });

  it("forgets an earlier place when the last row is edited", () => {
    rememberEditPlace("host", "agent", "two");
    rememberEditPlace("host", "agent", undefined);
    expect(takeEditPlace("host", "agent")).toBeUndefined();
  });
});
