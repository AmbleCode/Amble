import { describe, expect, it } from "vitest";
import { survivesStripMarkdown } from "./extra-common.js";
import { ircShowsWhole } from "./irc.js";

describe("what a plain-text platform can show of a command", () => {
  it.each(["npm test -- --run", "rm -rf dist && ls *.log", "npm ci\nnpm test"])(
    "keeps %j whole",
    (command) => {
      expect(survivesStripMarkdown(command)).toBe(true);
      expect(ircShowsWhole(command)).toBe(true);
    },
  );

  it.each(["python __init__.py", "echo `whoami`", "# note\nls"])(
    "knows %j would lose characters",
    (command) => {
      expect(survivesStripMarkdown(command)).toBe(false);
      expect(ircShowsWhole(command)).toBe(false);
    },
  );

  it("knows IRC would cut a long list of lines", () => {
    expect(ircShowsWhole(Array.from({ length: 25 }, () => "ls").join("\n"))).toBe(false);
  });
});
