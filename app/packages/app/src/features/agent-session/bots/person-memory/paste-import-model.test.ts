import { describe, expect, it } from "vitest";
import { readPastedMemories } from "./paste-import-model";

describe("pasted memories", () => {
  it("takes the bulleted lines and leaves headings, fences and remarks", () => {
    const answer = [
      "```",
      "## Instructions",
      "- Answer briefly.",
      "## Memories",
      "* I live in Lisbon.",
      "• I write Rust.",
      "```",
      "That is the complete set.",
    ].join("\r\n");
    expect(readPastedMemories(answer, [], 4000)).toEqual([
      "Answer briefly.",
      "I live in Lisbon.",
      "I write Rust.",
    ]);
  });

  it("drops repeats and saved facts, and cuts long entries", () => {
    expect(readPastedMemories("- Tea\n- tea\n- Coffee", ["coffee "], 4000)).toEqual(["Tea"]);
    expect(readPastedMemories("- abcdef", [], 3)).toEqual(["abc"]);
  });
});
