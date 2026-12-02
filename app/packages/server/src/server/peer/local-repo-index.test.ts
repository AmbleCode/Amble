import { describe, expect, it } from "vitest";
import { buildLocalRepoKeys } from "./local-repo-index.js";

describe("buildLocalRepoKeys", () => {
  it("canonicalizes workspace remotes and deduplicates worktrees", () => {
    const keys = buildLocalRepoKeys({
      cwds: ["/repo/main", "/repo/worktree", "/other"],
      peekRemoteUrl: (cwd) => {
        if (cwd.startsWith("/repo")) return "git@github.com:Owner/Name.git";
        if (cwd === "/other") return "https://github.com/o/other";
        return null;
      },
    });
    expect(keys).toEqual([
      { host: "github.com", owner: "owner", name: "name" },
      { host: "github.com", owner: "o", name: "other" },
    ]);
  });

  it("skips workspaces without a canonical remote", () => {
    expect(
      buildLocalRepoKeys({
        cwds: ["/a", "/b"],
        peekRemoteUrl: (cwd) => (cwd === "/a" ? "not-a-remote" : null),
      }),
    ).toEqual([]);
  });
});
