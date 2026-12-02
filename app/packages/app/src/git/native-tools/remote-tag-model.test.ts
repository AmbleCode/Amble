import { expect, test, vi } from "vitest";
import { openRemoteProtectionForm } from "./remote-protection-model";
import {
  openRemoteBranchDeletionForm,
  reviewedRemoteBranchOperation,
} from "./remote-branch-deletion-model";
import { openGitToolsModel } from "./model";
const oid = "a".repeat(40);
const page = (policy = false) => ({
  workspaceId: "w",
  projectId: "p",
  remote: "origin",
  ref: "refs/tags/release+é",
  destinationIdentity: "b".repeat(64),
  remoteOid: oid,
  source: "host-owner-remote" as const,
  status: "unprotected" as const,
  revision: "policy-one",
  reviewToken: "tag-review",
  purpose: policy ? ("remote-tag-protection" as const) : ("remote-tag-deletion" as const),
  expiresAt: new Date(Date.now() + 60000).toISOString(),
});
function fixture(policy = false) {
  let context = {
    workspaceId: "w",
    projectId: "p" as string | null,
    identity: "host:w:tag:owner",
    unavailable: null as string | null,
    guard: { head: oid, stateToken: "c".repeat(64) },
  };
  const inspect = vi.fn(async () => page(policy)),
    save = vi.fn(async () => true),
    saveDraft = vi.fn();
  const form = policy
    ? openRemoteProtectionForm({
        tag: true,
        context: () => context,
        inspect: inspect as never,
        save,
        saveDraft,
      })
    : openRemoteBranchDeletionForm({
        tag: true,
        context: () => context,
        inspect: inspect as never,
        remove: save,
        saveDraft,
      });
  form.setField("remote", "origin");
  form.setField("ref", page().ref);
  return {
    form,
    inspect,
    save,
    saveDraft,
    context: (patch: Partial<typeof context>) => {
      context = { ...context, ...patch };
    },
  };
}
test.each([false, true])(
  "tag forms reject branch namespaces and foreign purpose responses: policy %s",
  async (policy) => {
    const f = fixture(policy);
    f.form.setField("ref", "refs/heads/release");
    await f.form.inspect();
    expect(f.inspect).not.toHaveBeenCalled();
    f.form.setField("ref", page().ref);
    f.inspect.mockResolvedValueOnce({
      ...page(policy),
      purpose: "remote-branch-deletion",
    } as never);
    await f.form.inspect();
    expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_INVALID_RESPONSE");
    expect(f.form.selectReview()).toBeNull();
  },
);
test("tag deletion retires original runtime generation and recovery keeps the authored draft", async () => {
  const f = fixture();
  await f.form.inspect();
  const selected = f.form.selectReview();
  expect(selected).not.toBeNull();
  if (!selected || !("purpose" in selected.page)) throw new Error("FIXTURE_REVIEW_MISSING");
  expect(reviewedRemoteBranchOperation(selected as never).kind).toBe("remoteTagDeleteReviewed");
  f.context({ identity: "retired" });
  expect(f.form.check(selected as never)).toBe("GIT_TOOLS_STALE_REVIEW");
  f.context({ identity: "fresh-generation" });
  expect(f.form.check(selected as never)).toBe("GIT_TOOLS_STALE_REVIEW");
  expect(f.form.getState().ref).toBe(page().ref);
  await f.form.inspect();
  expect(f.form.selectReview()).not.toBeNull();
});
test("tag deletion consumes its review on UNKNOWN and never automatically resends", async () => {
  const f = fixture();
  await f.form.inspect();
  const selected = f.form.selectReview();
  if (!selected) throw new Error("FIXTURE_REVIEW_MISSING");
  f.save.mockRejectedValueOnce(new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"));
  const form = f.form as ReturnType<typeof openRemoteBranchDeletionForm>;
  expect(await form.remove(selected as never)).toBe(false);
  expect(form.getState().diagnostic).toBe("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(await form.remove(selected as never)).toBe(false);
  expect(f.save).toHaveBeenCalledTimes(1);
  expect(form.getState().ref).toBe(page().ref);
});
test("tag policy saves one consumed review and retains authored status without transferring authority", async () => {
  const f = fixture(true),
    form = f.form as ReturnType<typeof openRemoteProtectionForm>;
  form.setStatus("unprotected");
  await form.inspect();
  const selected = form.selectReview();
  if (!selected) throw new Error("FIXTURE_REVIEW_MISSING");
  expect(await form.save(selected)).toBe(true);
  expect(await form.save(selected)).toBe(false);
  expect(f.save).toHaveBeenCalledTimes(1);
  expect(f.saveDraft).toHaveBeenLastCalledWith({
    remote: "origin",
    ref: page().ref,
    status: "unprotected",
  });
});
test("parent draft owner keeps tag protection deletion and branch drafts separate across form remounts", () => {
  const model = openGitToolsModel();
  model.saveRemoteTagPolicyDraft("host:w:p", {
    remote: "backup",
    ref: "refs/tags/draft",
    status: "unprotected",
  });
  model.saveRemoteTagDeletionDraft("host:w:p", { remote: "origin", ref: "refs/tags/delete-draft" });
  model.saveRemoteDeletionDraft("host:w:p", { remote: "other", ref: "refs/heads/branch-draft" });
  expect(model.readRemoteTagPolicyDraft("host:w:p").status).toBe("unprotected");
  expect(model.readRemoteTagDeletionDraft("host:w:p").ref).toBe("refs/tags/delete-draft");
  expect(model.readRemoteDeletionDraft("host:w:p").ref).toBe("refs/heads/branch-draft");
  expect(model.readRemoteTagDeletionDraft("other:w:p").ref).toBe("refs/tags/");
});
