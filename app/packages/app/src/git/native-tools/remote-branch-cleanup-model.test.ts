import { expect, test, vi } from "vitest";
import type { GitToolsRemoteBranchCleanup } from "@getpaseo/protocol/git-tools";
import {
  openRemoteBranchDeletionForm,
  reviewedRemoteBranchOperation,
} from "./remote-branch-deletion-model";
function fixture() {
  let context = {
    workspaceId: "w",
    projectId: "p",
    identity: "source-1",
    unavailable: null as string | null,
    guard: { head: "a".repeat(40), stateToken: "b".repeat(64) },
  };
  const page: GitToolsRemoteBranchCleanup = {
    workspaceId: "w",
    projectId: "p",
    remote: "origin",
    ref: "refs/heads/topic",
    baseRef: "refs/heads/main",
    baseOid: "d".repeat(40),
    remoteOid: "a".repeat(40),
    destinationIdentity: "c".repeat(64),
    source: "host-owner-remote",
    purpose: "remote-branch-cleanup",
    status: "unprotected",
    revision: "policy-1",
    eligibility: "ready",
    reviewToken: "cleanup-1",
    expiresAt: "2099-01-01T00:00:00Z",
  };
  const inspect = vi.fn(async () => page),
    remove = vi.fn(async () => true),
    saveDraft = vi.fn();
  const form = openRemoteBranchDeletionForm({
    cleanup: true,
    context: () => context,
    inspect,
    remove,
    saveDraft,
    initialDraft: { remote: "origin", ref: page.ref, baseRef: page.baseRef },
  });
  return {
    form,
    page,
    inspect,
    remove,
    saveDraft,
    context: (patch: Partial<typeof context>) => {
      context = { ...context, ...patch };
    },
  };
}
test("remote cleanup copies all exact reviewed fields and uses live three-field authored input", async () => {
  const f = fixture();
  await f.form.inspect();
  expect(f.inspect).toHaveBeenCalledExactlyOnceWith(
    "origin",
    "refs/heads/topic",
    "refs/heads/main",
  );
  const review = f.form.selectReview()!;
  f.page.baseOid = "e".repeat(40);
  expect(reviewedRemoteBranchOperation(review)).toMatchObject({
    kind: "remoteBranchCleanupDelete",
    baseOid: "d".repeat(40),
    policyRevision: "policy-1",
  });
  f.form.setField("baseRef", "refs/heads/");
  expect(f.form.selectReview()).toBeNull();
  await f.form.inspect();
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_INVALID_REQUEST");
  expect(f.inspect).toHaveBeenCalledTimes(1);
  expect(f.saveDraft).toHaveBeenLastCalledWith({
    remote: "origin",
    ref: "refs/heads/topic",
    baseRef: "refs/heads/",
  });
});
test.each(["base-is-candidate", "objects-unavailable", "not-merged", "base-absent"] as const)(
  "remote cleanup %s observation grants no review",
  async (eligibility) => {
    const f = fixture();
    f.inspect.mockResolvedValue({ ...f.page, eligibility });
    await f.form.inspect();
    expect(f.form.getState().review).toBeNull();
    expect(f.form.getState().diagnostic).toBe(
      `GIT_TOOLS_REMOTE_CLEANUP_${eligibility.replaceAll("-", "_").toUpperCase()}`,
    );
    expect(f.remove).not.toHaveBeenCalled();
  },
);
test("remote cleanup refuses a schema-valid different base or deletion-purpose observation", async () => {
  const f = fixture();
  for (const patch of [{ baseRef: "refs/heads/other" }, { purpose: "remote-branch-deletion" }]) {
    f.inspect.mockResolvedValueOnce({ ...f.page, ...patch } as GitToolsRemoteBranchCleanup);
    await f.form.inspect();
    expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_INVALID_RESPONSE");
    expect(f.form.selectReview()).toBeNull();
  }
});
test.each(["GIT_TOOLS_OWNER_REQUIRED", "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"])(
  "remote cleanup %s effect consumes selection without retry and recovers only with fresh inspection",
  async (code) => {
    const f = fixture();
    await f.form.inspect();
    const review = f.form.selectReview()!;
    f.remove.mockRejectedValueOnce(new Error(code));
    expect(await f.form.remove(review)).toBe(false);
    expect(f.form.getState().diagnostic).toBe(code);
    expect(await f.form.remove(review)).toBe(false);
    expect(f.remove).toHaveBeenCalledTimes(1);
    await f.form.inspect();
    expect(f.form.selectReview()).not.toBeNull();
  },
);
test("remote cleanup restored source retires authority while preserving the three authored fields", async () => {
  const f = fixture();
  await f.form.inspect();
  const review = f.form.selectReview()!;
  f.context({ identity: "restored-source-2" });
  expect(await f.form.remove(review)).toBe(false);
  expect(f.form.getState()).toMatchObject({
    remote: "origin",
    ref: "refs/heads/topic",
    baseRef: "refs/heads/main",
  });
  expect(f.remove).not.toHaveBeenCalled();
  await f.form.inspect();
  expect(f.form.selectReview()).not.toBeNull();
});
