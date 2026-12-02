import { expect, test, vi } from "vitest";
import type { GitToolsRemoteBranchDeletion } from "@getpaseo/protocol/git-tools";
import { openRemoteBranchDeletionForm } from "./remote-branch-deletion-model";

function fixture() {
  let context = {
    workspaceId: "w",
    projectId: "p" as string | null,
    identity: "host:w:owner",
    unavailable: null as string | null,
    guard: { head: "a".repeat(40) as string | null, stateToken: "b".repeat(64) },
  };
  const page: GitToolsRemoteBranchDeletion = {
    workspaceId: "w",
    projectId: "p",
    remote: "origin",
    ref: "refs/heads/topic",
    remoteOid: "a".repeat(40),
    destinationIdentity: "c".repeat(64),
    source: "host-owner-remote",
    purpose: "remote-branch-deletion",
    status: "unprotected",
    revision: "policy-one",
    reviewToken: "deletion-review",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  };
  const inspect = vi.fn(async () => page),
    remove = vi.fn(async () => true);
  const form = openRemoteBranchDeletionForm({ context: () => context, inspect, remove });
  form.setField("remote", "origin");
  form.setField("ref", page.ref);
  return {
    form,
    page,
    inspect,
    remove,
    context: (patch: Partial<typeof context>) => {
      context = { ...context, ...patch };
    },
  };
}
test("remote deletion pre-effect denial preserves its diagnostic and consumes review", async () => {
  const f = fixture();
  await f.form.inspect();
  const review = f.form.selectReview()!;
  f.remove.mockRejectedValue(new Error("GIT_TOOLS_OWNER_REQUIRED"));
  expect(await f.form.remove(review)).toBe(false);
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_OWNER_REQUIRED");
  expect(await f.form.remove(review)).toBe(false);
  expect(f.remove).toHaveBeenCalledOnce();
});
test("remote deletion uses exact editor drafts and clones the observed policy/ref/OID", async () => {
  const f = fixture();
  f.form.setField("remote", "backup");
  f.page.remote = "backup";
  await f.form.inspect();
  expect(f.inspect).toHaveBeenCalledExactlyOnceWith("backup", "refs/heads/topic");
  const review = f.form.selectReview()!;
  f.page.revision = "edited";
  f.page.remoteOid = "d".repeat(40);
  expect(review.page.revision).toBe("policy-one");
  expect(review.page.remoteOid).toBe("a".repeat(40));
  expect(f.remove).not.toHaveBeenCalled();
});
test("remote deletion denies absent/unknown/protected observations without an effect review", async () => {
  const f = fixture();
  for (const [patch, code] of [
    [{ remoteOid: null }, "REF_ABSENT"],
    [{ status: "unknown", revision: null }, "PROTECTION_UNKNOWN"],
    [{ status: "protected" }, "PROTECTED"],
  ] as const) {
    f.inspect.mockResolvedValueOnce({ ...f.page, ...patch });
    await f.form.inspect();
    expect(f.form.getState().review).toBeNull();
    expect(f.form.getState().diagnostic).toBe(`GIT_TOOLS_REMOTE_DELETION_${code}`);
  }
  expect(f.remove).not.toHaveBeenCalled();
});
test("remote deletion refuses partial refs and unavailable source/Owner/capability before inspection", async () => {
  const f = fixture();
  for (const unavailable of [
    "GIT_TOOLS_OWNER_REQUIRED",
    "GIT_TOOLS_DENIED",
    "GIT_TOOLS_HOST_UPDATE_REQUIRED",
  ]) {
    f.context({ unavailable });
    await f.form.inspect();
    expect(f.form.getState().diagnostic).toBe(unavailable);
  }
  f.context({ unavailable: null });
  f.form.setField("ref", "refs/heads/");
  await f.form.inspect();
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_INVALID_REQUEST");
  expect(f.inspect).not.toHaveBeenCalled();
  expect(f.remove).not.toHaveBeenCalled();
});
test("remote deletion refuses foreign workspace/project/key or policy-edit purpose", async () => {
  const f = fixture();
  for (const patch of [
    { workspaceId: "foreign" },
    { projectId: "foreign" },
    { remote: "foreign" },
    { ref: "refs/heads/other" },
    { purpose: "remote-protection" },
    { destinationIdentity: "forged" },
  ]) {
    f.inspect.mockResolvedValueOnce({ ...f.page, ...patch } as GitToolsRemoteBranchDeletion);
    await f.form.inspect();
    expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_INVALID_RESPONSE");
    expect(f.form.getState().review).toBeNull();
  }
  expect(f.remove).not.toHaveBeenCalled();
});
test("remote deletion ignores late observations after a source lifetime change", async () => {
  const f = fixture();
  let resolve!: (page: GitToolsRemoteBranchDeletion) => void;
  f.inspect.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = f.form.inspect();
  f.context({ identity: "restored-source:new-lifetime" });
  resolve(f.page);
  await pending;
  expect(f.form.getState().review).toBeNull();
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_STALE_REVIEW");
});
test("remote deletion retires edited/stale/expired/closed reviews while preserving drafts", async () => {
  const f = fixture();
  await f.form.inspect();
  const review = f.form.selectReview()!;
  f.context({ guard: { head: null, stateToken: "d".repeat(64) } });
  expect(await f.form.remove(review)).toBe(false);
  expect(f.remove).not.toHaveBeenCalled();
  f.form.setField("ref", "refs/heads/draft");
  expect(f.form.selectReview()).toBeNull();
  expect(f.form.getState().ref).toBe("refs/heads/draft");
  const expired = fixture();
  expired.page.expiresAt = new Date(Date.now() - 1000).toISOString();
  await expired.form.inspect();
  expect(expired.form.getState().diagnostic).toBe("GIT_TOOLS_EXPIRED_REVIEW");
  const closed = fixture();
  await closed.form.inspect();
  const old = closed.form.selectReview()!;
  closed.form.close();
  expect(await closed.form.remove(old)).toBe(false);
  expect(closed.remove).not.toHaveBeenCalled();
});
test("remote deletion consumes before dispatch, refuses duplicates and requires a fresh review after UNKNOWN", async () => {
  const f = fixture();
  await f.form.inspect();
  const review = f.form.selectReview()!;
  let reject!: (error: Error) => void;
  f.remove.mockImplementationOnce(
    () =>
      new Promise((_done, fail) => {
        reject = fail;
      }),
  );
  const pending = f.form.remove(review);
  expect(f.form.getState().review).toBeNull();
  expect(await f.form.remove(review)).toBe(false);
  expect(f.remove).toHaveBeenCalledTimes(1);
  reject(new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"));
  await pending;
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(await f.form.remove(review)).toBe(false);
  expect(f.remove).toHaveBeenCalledTimes(1);
  expect(f.form.getState().remote).toBe("origin");
  expect(f.form.getState().ref).toBe(f.page.ref);
  await f.form.inspect();
  expect(await f.form.remove(f.form.selectReview()!)).toBe(true);
  expect(f.remove).toHaveBeenCalledTimes(2);
});
