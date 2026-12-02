import { describe, expect, test, vi } from "vitest";

import { renameBranchUnderAdmission } from "./branch-rename.js";

function ports(branchAfter: string | null) {
  return {
    runGitCommand: vi.fn(async () => ({ stdout: "", stderr: "", truncated: false })),
    getCurrentBranch: vi.fn(async () => branchAfter),
  };
}

describe("renameBranchUnderAdmission", () => {
  test("without an admission it runs the plain rename", async () => {
    const p = ports("next");
    const result = await renameBranchUnderAdmission({
      cwd: "/repo",
      newName: "next",
      previousBranch: "prev",
      repositoryCwd: "/repo",
      ...p,
    });
    expect(result).toBe("next");
    expect(p.runGitCommand).toHaveBeenCalledWith(
      ["branch", "-m", "next"],
      expect.objectContaining({ cwd: "/repo", beforeSpawn: undefined }),
    );
  });

  test("an admitted rename pins the old name and confirms", async () => {
    const p = ports("next");
    const confirm = vi.fn(async () => {});
    const result = await renameBranchUnderAdmission({
      cwd: "/repo",
      newName: "next",
      previousBranch: "prev",
      repositoryCwd: "/repo",
      admission: async () => ({ beforeSpawn: () => {}, confirm }),
      ...p,
    });
    expect(result).toBe("next");
    expect(p.runGitCommand).toHaveBeenCalledWith(
      ["branch", "-m", "--", "prev", "next"],
      expect.anything(),
    );
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  test("a launched rename with the wrong result asks for a refresh", async () => {
    const p = ports("prev");
    await expect(
      renameBranchUnderAdmission({
        cwd: "/repo",
        newName: "next",
        previousBranch: "prev",
        repositoryCwd: "/repo",
        admission: async () => ({ beforeSpawn: () => {}, confirm: async () => {} }),
        runGitCommand: vi.fn(async (_args, options) => {
          options?.beforeSpawn?.();
          return { stdout: "", stderr: "", truncated: false };
        }),
        getCurrentBranch: p.getCurrentBranch,
      }),
    ).rejects.toThrow("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
  });
});
