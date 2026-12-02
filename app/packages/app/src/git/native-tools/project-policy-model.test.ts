import { expect, test, vi } from "vitest";
import { openProjectPolicyForm } from "./project-policy-model";
function fixture() {
  let context = {
    identity: "host:w:owner",
    workspaceId: "w",
    projectId: "p" as string | null,
    unavailable: null as string | null,
    guard: { head: "a".repeat(40) as string | null, stateToken: "b".repeat(64) },
  };
  const page = {
    workspaceId: "w",
    projectId: "p",
    revision: "revision-one",
    entries: [
      { ref: "refs/heads/other", status: "protected" as const },
      { ref: "refs/heads/topic", status: "protected" as const },
    ],
    source: "host-owner" as const,
  };
  const inspect = vi.fn(async () => page),
    save = vi.fn(async () => true);
  const form = openProjectPolicyForm({ context: () => context, inspect, save });
  form.setRef("refs/heads/topic");
  return {
    form,
    page,
    inspect,
    save,
    context: (patch: Partial<typeof context>) => {
      context = { ...context, ...patch };
    },
  };
}
test("local review pins exact scope and revision, preserves other entries and clones observed policy", async () => {
  const f = fixture();
  expect(f.inspect).not.toHaveBeenCalled();
  f.form.setStatus("unprotected");
  await f.form.inspect();
  const review = f.form.selectReview()!;
  expect(review.operation).toEqual({
    kind: "projectGitPolicySet",
    projectId: "p",
    expectedRevision: "revision-one",
    entries: [
      { ref: "refs/heads/other", status: "protected" },
      { ref: "refs/heads/topic", status: "unprotected" },
    ],
    confirm: true,
  });
  f.page.entries.pop();
  expect(review.page.entries).toHaveLength(2);
  expect(await f.form.save(review)).toBe(true);
  expect(f.save).toHaveBeenCalledWith(review);
});
test("unknown explicitly removes only the selected local decision; partial edits cannot reuse the prior valid ref", async () => {
  const f = fixture();
  f.form.setStatus("unknown");
  await f.form.inspect();
  expect(f.form.selectReview()?.operation.entries).toEqual([
    { ref: "refs/heads/other", status: "protected" },
  ]);
  f.form.setRef("refs/heads/");
  expect(f.form.getState().review).toBeNull();
  await f.form.inspect();
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_INVALID_REQUEST");
  expect(f.inspect).toHaveBeenCalledTimes(1);
});
test.each([
  "GIT_TOOLS_OWNER_REQUIRED",
  "GIT_TOOLS_DENIED",
  "GIT_TOOLS_HOST_UPDATE_REQUIRED",
  "GIT_TOOLS_HOST_OFFLINE",
])("local management refuses %s before dispatch and keeps drafts", async (unavailable) => {
  const f = fixture();
  f.context({ unavailable });
  await f.form.inspect();
  expect(f.inspect).not.toHaveBeenCalled();
  expect(f.form.getState().ref).toBe("refs/heads/topic");
  expect(f.form.getState().diagnostic).toBe(unavailable);
});
test.each(["identity", "workspaceId", "projectId", "guard"])(
  "local review rejects late reads and save after %s replacement",
  async (field) => {
    const f = fixture();
    let resolve!: (page: typeof f.page) => void;
    f.inspect.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = f.form.inspect();
    f.context(
      field === "guard"
        ? { guard: { head: null, stateToken: "c".repeat(64) } }
        : { [field]: "changed" },
    );
    resolve(f.page);
    await pending;
    expect(f.form.getState().review).toBeNull();
    expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_STALE_REVIEW");
  },
);
test("local form rejects foreign/malformed pages and preserves stale or withdrawn drafts through restoration", async () => {
  const f = fixture();
  f.inspect.mockResolvedValueOnce({ ...f.page, projectId: "foreign" });
  await f.form.inspect();
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_INVALID_RESPONSE");
  await f.form.inspect();
  const review = f.form.selectReview()!;
  f.context({ identity: "withdrawn", unavailable: "GIT_TOOLS_DENIED" });
  expect(await f.form.save(review)).toBe(false);
  f.context({ identity: "restored", unavailable: null });
  expect(await f.form.save(review)).toBe(false);
  expect(f.save).not.toHaveBeenCalled();
  await f.form.inspect();
  expect(f.form.selectReview()).not.toBeNull();
});
test("local review expires, consumes uncertain saves once and requires explicit fresh inspection", async () => {
  const f = fixture();
  await f.form.inspect();
  const expired = f.form.selectReview()!;
  expired.expiresAtMs = Date.now() - 1;
  expect(await f.form.save(expired)).toBe(false);
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_EXPIRED_REVIEW");
  await f.form.inspect();
  const review = f.form.selectReview()!;
  f.save.mockRejectedValueOnce(new Error("unknown"));
  expect(await f.form.save(review)).toBe(false);
  expect(await f.form.save(review)).toBe(false);
  expect(f.save).toHaveBeenCalledTimes(1);
  expect(f.form.getState().ref).toBe("refs/heads/topic");
  f.form.close();
  await f.form.inspect();
  expect(f.inspect).toHaveBeenCalledTimes(2);
});
