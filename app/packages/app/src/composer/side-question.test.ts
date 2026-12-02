import { describe, expect, it } from "vitest";
import { parseSideQuestionText, readSideAnswer } from "./side-question";

describe("parseSideQuestionText", () => {
  it("returns the trimmed question", () => {
    expect(parseSideQuestionText("/btw  what is a lease?  ")).toBe("what is a lease?");
    expect(parseSideQuestionText("  /btw multi\nline")).toBe("multi\nline");
  });

  it("returns an empty question for a bare command", () => {
    expect(parseSideQuestionText("/btw")).toBe("");
  });

  it("ignores ordinary text and other commands", () => {
    expect(parseSideQuestionText("by the way /btw")).toBeNull();
    expect(parseSideQuestionText("/btwx hi")).toBeNull();
    expect(parseSideQuestionText("/busy steer")).toBeNull();
  });
});

describe("readSideAnswer", () => {
  it("reads only a string sideAnswer", () => {
    expect(readSideAnswer({ sideAnswer: "42" })).toBe("42");
    expect(readSideAnswer({ sideAnswer: 42 })).toBeUndefined();
    expect(readSideAnswer({})).toBeUndefined();
    expect(readSideAnswer(undefined)).toBeUndefined();
  });
});
