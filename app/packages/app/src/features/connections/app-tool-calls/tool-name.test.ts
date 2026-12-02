import { describe, expect, it } from "vitest";
import { readableToolName } from "./tool-name";

describe("readableToolName", () => {
  it.each([
    ["send_email", "Send email"],
    ["listIssues", "List issues"],
    ["getHTMLContent", "Get html content"],
    ["listAPIs", "List apis"],
    ["listPRsForRepo", "List prs for repo"],
  ])("reads %s as %s", (name, sentence) => {
    expect(readableToolName(name)).toBe(sentence);
  });
});
