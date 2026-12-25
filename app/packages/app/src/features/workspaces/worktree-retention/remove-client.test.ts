import { describe, expect, it, vi } from "vitest";

import { confirmAndRemoveWorktree } from "./remove-client";

describe("confirmAndRemoveWorktree", () => {
  it("sends nothing when the person declines", async () => {
    const archivePaseoWorktree = vi.fn();
    await confirmAndRemoveWorktree({ archivePaseoWorktree }, "/wt", async () => false);
    expect(archivePaseoWorktree).not.toHaveBeenCalled();
  });

  it("asks the host to apply its safety check, and reports a refusal", async () => {
    const archivePaseoWorktree = vi.fn(async () => ({
      success: false,
      error: { message: "The worktree has commits that are not pushed." },
    }));
    const failure = await confirmAndRemoveWorktree(
      { archivePaseoWorktree },
      "/wt",
      async () => true,
    );
    expect(archivePaseoWorktree).toHaveBeenCalledWith({
      worktreePath: "/wt",
      scope: "worktree",
      onlyIfRemovable: true,
    });
    expect(failure).toBe("The worktree has commits that are not pushed.");
  });

  it("reports a directory the host left behind", async () => {
    const archivePaseoWorktree = vi.fn(async () => ({
      success: true,
      error: null,
      directoryLeftBehind: { path: "/wt", reason: "The worktree has uncommitted changes." },
    }));
    expect(await confirmAndRemoveWorktree({ archivePaseoWorktree }, "/wt", async () => true)).toBe(
      "The worktree has uncommitted changes.",
    );
  });
});
