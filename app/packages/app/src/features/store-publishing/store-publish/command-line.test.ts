import { expect, test } from "vitest";
import { formatCommandLine, parseCommandLine } from "./command-line";

test("splits on spaces and keeps quoted arguments and Windows paths", () => {
  expect(parseCommandLine(`  node  "C:\\My Tools\\ship.mjs" --note 'a "b" c' ""`)).toEqual({
    program: "node",
    args: ["C:\\My Tools\\ship.mjs", "--note", 'a "b" c', ""],
  });
});

test.each(["", "   ", 'node "open', "a && b", "a | b", "a > out", "a; b", "a `b`"])(
  "refuses %j, which no shell would interpret",
  (line) => {
    expect(parseCommandLine(line)).toBeNull();
  },
);

test("an edited command reads back exactly", () => {
  const args = ["a b", 'say "hi"', "", `"'`, "x&&y", "C:\\path"];
  expect(parseCommandLine(formatCommandLine("node", args))).toEqual({ program: "node", args });
});
