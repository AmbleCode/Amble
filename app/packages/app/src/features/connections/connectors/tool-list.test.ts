import { describe, expect, it } from "vitest";
import { filterConnectorTools, readableToolName } from "./tool-list";

describe("readableToolName", () => {
  it.each([
    ["send_email", "Send email"],
    ["listIssues", "List issues"],
    ["create-page", "Create page"],
    ["GET_PR.diff", "Get pr diff"],
    ["search", "Search"],
  ])("%s reads as %s", (name, expected) => {
    expect(readableToolName(name)).toBe(expected);
  });
});

describe("filterConnectorTools", () => {
  const tools = [
    { name: "send_email", description: "Send a message from the mailbox." },
    { name: "list_labels", title: "Labels" },
    { name: "searchThreads" },
  ];

  it("matches every word across name, readable name, title and description", () => {
    expect(filterConnectorTools(tools, "")).toEqual(tools);
    expect(filterConnectorTools(tools, "send mailbox").map((tool) => tool.name)).toEqual([
      "send_email",
    ]);
    expect(filterConnectorTools(tools, "LABELS").map((tool) => tool.name)).toEqual(["list_labels"]);
    expect(filterConnectorTools(tools, "search threads").map((tool) => tool.name)).toEqual([
      "searchThreads",
    ]);
    expect(filterConnectorTools(tools, "calendar")).toEqual([]);
  });
});
