import { describe, expect, it } from "vitest";
import { gitToolsFailure } from "./failure";
describe("Git tool recovery diagnostics", () => {
  it.each([
    { code: "GIT_TOOLS_METADATA_LIMIT", message: "C:/private/repository" },
    new Error("GIT_TOOLS_METADATA_LIMIT C:/private/repository"),
  ])("explains metadata scan limits without blaming connectivity or exposing paths", (error) => {
    for (const read of [true, false]) {
      const failure = gitToolsFailure(error, read);
      expect(failure.code).toBe("GIT_TOOLS_METADATA_LIMIT");
      expect(failure.message).toBe(
        "GIT_TOOLS_METADATA_LIMIT: Git metadata is too large to scan safely. On the selected computer, run `git maintenance run` in this repository (or move large tool data out of its .git folder), then retry.",
      );
      expect(failure.denied).toBe(false);
      expect(failure.message).not.toContain("C:/private");
      expect(failure.message).not.toContain("when connected");
    }
  });
  it("keeps local policy and branch recovery and denial guidance scoped to their actual owners", () => {
    for (const kind of ["projectGitPolicySet", "branchDelete", "branchRename"] as const) {
      const failure = gitToolsFailure(
        { code: "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" },
        false,
        kind,
      );
      expect(failure.message).toContain(
        kind === "projectGitPolicySet" ? "Inspect local protection" : "inspect local branches",
      );
      expect(failure.message).not.toContain("stash");
    }
    for (const code of ["GIT_TOOLS_BRANCH_PROTECTED", "GIT_TOOLS_BRANCH_PROTECTION_UNKNOWN"])
      expect(gitToolsFailure({ code }).message).toContain(`${code}: This local branch`);
    expect(
      gitToolsFailure({ code: "GIT_TOOLS_OWNER_REQUIRED" }, false, "projectGitPolicySet").message,
    ).toContain("manage local branch protection");
  });
  it("retains the remote deletion diagnostic and gives destination-specific unknown guidance", () => {
    const failure = gitToolsFailure(
      { code: "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" },
      false,
      "remoteBranchDeleteReviewed",
    );
    expect(failure.code).toBe("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
    expect(failure.message).toContain("Inspect this remote branch again before another deletion.");
    expect(failure.message).not.toContain("stash");
  });
  it("keeps settings metadata denial and originating unknown guidance scoped to settings", () => {
    for (const code of ["GIT_TOOLS_SETTINGS_DENIED", "GIT_TOOLS_SETTINGS_METADATA_DENIED"]) {
      const failure = gitToolsFailure({ code, message: "private/config" }, true);
      expect(failure).toMatchObject({
        denied: false,
        deniedFile: false,
        settingsMetadataDenied: true,
      });
      expect(failure.message).toContain("Repository settings");
      expect(failure.message).not.toContain("private/config");
    }
    const error = { code: "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" };
    expect(gitToolsFailure(error, false, "repositorySettingSet").message).toContain(
      "setting change result is unknown",
    );
    expect(gitToolsFailure(error, false, "stashRecover").message).toContain("stash membership");
    expect(gitToolsFailure(error, false, "submoduleCheckout").message).toContain("checkout result");
  });
  it("purges denied submodule reads without mislabeling stale or unavailable targets", () => {
    const denied = gitToolsFailure(
      { code: "GIT_TOOLS_SUBMODULE_METADATA_DENIED", message: "private/source" },
      true,
    );
    expect(denied).toMatchObject({
      denied: false,
      deniedFile: false,
      submoduleMetadataDenied: true,
    });
    expect(denied.message).toContain("current access");
    expect(denied.message).not.toContain("private/source");
    for (const code of [
      "GIT_TOOLS_SUBMODULE_STALE_SELECTION",
      "GIT_TOOLS_SUBMODULE_TARGET_UNAVAILABLE",
      "GIT_TOOLS_SUBMODULE_NOT_INITIALIZED",
    ]) {
      const result = gitToolsFailure({ code }, true);
      expect(result).toMatchObject({ denied: false, deniedFile: false });
      expect(result.message).toContain(code);
      expect(result.message).not.toContain("Retry when connected");
    }
  });
  it("distinguishes denial and stale guards without exposing raw source or credentials", () => {
    const denied = gitToolsFailure(new Error("GIT_TOOLS_DENIED secret/source"));
    expect(denied.denied).toBe(true);
    expect(denied.message).not.toContain("secret/source");
    expect(gitToolsFailure(new Error("GIT_TOOLS_STALE_STATE"))).toMatchObject({
      denied: false,
      message: expect.stringContaining("repository changed"),
    });
  });
  it("retains truthful unknown-result recovery for unrecognized failures", () => {
    const error = new Error("remote https://secret@example.com failed at C:/private/file");
    expect(gitToolsFailure(error).message).toContain("result is unknown");
    expect(gitToolsFailure(error).message).not.toContain("secret");
    expect(gitToolsFailure(error, true).message).toContain("Retry when connected");
  });
  it("keeps worktree observation refusal distinct from missing or empty metadata", () => {
    for (const code of [
      "GIT_TOOLS_STALE_WORKTREES",
      "GIT_TOOLS_WORKTREE_ALREADY_LOCKED",
      "GIT_TOOLS_WORKTREE_NOT_LOCKED",
    ]) {
      const result = gitToolsFailure(Object.assign(new Error("private target"), { code }));
      expect(result.message).toBe(
        `${code}: Worktree details changed. Refresh and review this lock change again.`,
      );
      expect(result.denied).toBe(false);
    }
    expect(
      gitToolsFailure({ code: "GIT_TOOLS_INVALID_WORKTREE_METADATA" }, true).message,
    ).toContain("unavailable or inconsistent");
    expect(gitToolsFailure({ code: "GIT_TOOLS_WORKTREE_NOT_LINKED" }).message).toContain(
      "Only registered linked worktrees",
    );
  });
});
