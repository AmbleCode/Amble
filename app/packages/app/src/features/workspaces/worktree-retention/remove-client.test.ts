import { describe, expect, it, vi } from "vitest";

import { confirmAndRemoveWorktree } from "./remove-client";

describe("confirmAndRemoveWorktree", () => {
  it("sends nothing when the person declines", async () => {
    const archiveAmbleWorktree = vi.fn();
    await confirmAndRemoveWorktree({ archiveAmbleWorktree }, "/wt", async () => false);
    expect(archiveAmbleWorktree).not.toHaveBeenCalled();
  });

  it("asks the host to apply its safety check, and reports a refusal", async () => {
    const archiveAmbleWorktree = vi.fn(async () => ({
      success: false,
      error: { message: "The worktree has commits that are not pushed." },
    }));
    const failure = await confirmAndRemoveWorktree(
      { archiveAmbleWorktree },
      "/wt",
      async () => true,
    );
    expect(archiveAmbleWorktree).toHaveBeenCalledWith({
      worktreePath: "/wt",
      scope: "worktree",
      onlyIfRemovable: true,
    });
    expect(failure).toBe("The worktree has commits that are not pushed.");
  });

  it("reports a directory the host left behind", async () => {
    const archiveAmbleWorktree = vi.fn(async () => ({
      success: true,
      error: null,
      directoryLeftBehind: { path: "/wt", reason: "The worktree has uncommitted changes." },
    }));
    expect(await confirmAndRemoveWorktree({ archiveAmbleWorktree }, "/wt", async () => true)).toBe(
      "The worktree has uncommitted changes.",
    );
  });
});
