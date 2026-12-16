// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { getBuiltInLaunchOrder } from "./catalog";

describe("getBuiltInLaunchOrder", () => {
  it("leads with creating work in a primary pane", () => {
    expect(getBuiltInLaunchOrder("primary")).toEqual([
      "agent",
      "terminal",
      "changes",
      "diff",
      "files",
      "gitHistory",
      "repository",
      "publish",
      "vscodium",
      "browser",
      "preview",
      "nativePreview",
      "remoteDesktop",
      "pullRequest",
    ]);
  });

  it("leads with companion tools in a supporting pane", () => {
    expect(getBuiltInLaunchOrder("supporting")).toEqual([
      "changes",
      "terminal",
      "diff",
      "files",
      "gitHistory",
      "repository",
      "publish",
      "vscodium",
      "agent",
      "browser",
      "preview",
      "nativePreview",
      "remoteDesktop",
      "pullRequest",
    ]);
  });
});
