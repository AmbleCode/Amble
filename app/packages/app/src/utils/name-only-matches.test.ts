import { describe, expect, it } from "vitest";
import { nameOnlyMatches } from "./name-only-matches";

const project = {
  projectName: "Harbor",
  workspaceName: "Kitchen",
  checkout: { currentBranch: "main" },
};
const said = { agent: { title: "Unrelated" }, project, contentMatch: { snippet: "needle" } };
const named = { agent: { title: "Needle work" }, project, contentMatch: { snippet: "needle" } };
const unmarked = { agent: { title: "Anything" }, project };

describe("nameOnlyMatches", () => {
  it("drops a row found only by what was said in it", () => {
    expect(nameOnlyMatches([said, named, unmarked], "needle")).toEqual([named, unmarked]);
  });

  it("matches project and workspace names, but only titles within one workspace", () => {
    expect(nameOnlyMatches([said], "kitchen")).toEqual([said]);
    expect(nameOnlyMatches([said], "kitchen", { titlesOnly: true })).toEqual([]);
  });
});
