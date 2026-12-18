import { describe, expect, test } from "vitest";
import { DotenvError, reconcileDotenv } from "./dotenv.js";

const set = (content: string, values: Record<string, string>) =>
  reconcileDotenv(content, new Map(Object.entries(values)));

describe("reconcileDotenv", () => {
  test("updates in place and keeps every other line", () => {
    expect(set("# top\nA=1\n\nexport B = old # why\nC=3\n", { B: "new" })).toBe(
      "# top\nA=1\n\nexport B = 'new' # why\nC=3\n",
    );
  });
  test("appends what is missing", () => {
    expect(set("A=1", { B: "2", C: "3" })).toBe("A=1\nB='2'\nC='3'\n");
    expect(set("", { B: "2" })).toBe("B='2'\n");
  });
  test("keeps CRLF files CRLF", () => {
    expect(set("A=1\r\nB=2\r\n", { B: "x" })).toBe("A=1\r\nB='x'\r\n");
  });
  test("quotes so the value stays one assignment", () => {
    expect(set("", { A: "it's" })).toBe(`A="it's"\n`);
    expect(set("", { A: "a # b" })).toBe("A='a # b'\n");
    expect(set("", { A: `a'b"c` })).toBe(`A=a'b"c\n`);
  });
  test("an apostrophe in a bare value does not swallow the comment after it", () => {
    expect(set("A=it's # note\n", { A: "x" })).toBe("A='x' # note\n");
  });
  test.each([
    ["A=1\nA=2\n", "x", "duplicate_names"],
    ['KEY="first\nsecond"\n', "x", "multiline_values"],
    ["", `a'b"c #d`, "unsupported_value"],
  ])("refuses %j with %s", (content, value, code) => {
    let thrown: unknown;
    try {
      set(content, { A: value });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(DotenvError);
    // The message is the code alone: no file content, no value.
    expect((thrown as Error).message).toBe(code);
  });
});
