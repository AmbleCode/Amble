import { expect, test, vi } from "vitest";
import { openRemoteProtectionForm } from "./remote-protection-model";

function fixture() {
  let context = {
    identity: "host:w:owner",
    projectId: "p" as string | null,
    unavailable: null as string | null,
    guard: { head: "a".repeat(40) as string | null, stateToken: "b".repeat(64) },
  };
  const page = {
    workspaceId: "w",
    projectId: "p",
    remote: "origin",
    ref: "refs/heads/topic",
    remoteOid: "a".repeat(40),
    destinationIdentity: "c".repeat(64),
    source: "host-owner-remote" as const,
    status: "unknown" as const,
    revision: null,
    reviewToken: "opaque",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  };
  const inspect = vi.fn(async () => page),
    save = vi.fn(async () => true);
  const form = openRemoteProtectionForm({ context: () => context, inspect, save });
  form.setField("remote", "origin");
  form.setField("ref", page.ref);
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
test("remote protection inspects exact authored remote/ref and preserves unknown protection", async () => {
  const f = fixture();
  expect(f.inspect).not.toHaveBeenCalled();
  f.form.setField("remote", "backup");
  f.page.remote = "backup";
  await f.form.inspect();
  expect(f.inspect).toHaveBeenCalledWith("backup", "refs/heads/topic");
  expect(f.form.getState().review?.page.status).toBe("unknown");
  expect(f.form.getState().review?.status).toBe("protected");
  const review = f.form.selectReview()!;
  f.page.remoteOid = "d".repeat(40);
  expect(review.page.remoteOid).toBe("a".repeat(40));
});
test("remote protection refuses Owner/capability denial and incomplete edits before dispatch", async () => {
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
});
test("remote protection rejects foreign project/ref and malformed observed identity", async () => {
  const f = fixture();
  for (const patch of [
    { projectId: "foreign" },
    { ref: "refs/heads/other" },
    { destinationIdentity: "forged" },
  ]) {
    f.inspect.mockResolvedValueOnce({ ...f.page, ...patch });
    await f.form.inspect();
    expect(f.form.getState().review).toBeNull();
    expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_INVALID_RESPONSE");
  }
});
test.each(["identity", "projectId", "unavailable"])(
  "remote protection ignores late inspection after %s withdrawal",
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
    f.context({ [field]: field === "unavailable" ? "GIT_TOOLS_DENIED" : "foreign" });
    resolve(f.page);
    await pending;
    expect(f.form.getState().review).toBeNull();
    expect(f.form.getState().diagnostic).toMatch(/GIT_TOOLS_(DENIED|STALE_REVIEW)/);
    expect(f.form.getState().ref).toBe(f.page.ref);
  },
);
test("remote protection status edits invalidate review and stale guard prevents saving", async () => {
  const f = fixture();
  await f.form.inspect();
  const old = f.form.selectReview()!;
  f.form.setStatus("unprotected");
  expect(await f.form.save(old)).toBe(false);
  await f.form.inspect();
  const review = f.form.selectReview()!;
  f.context({ guard: { ...review.guard, stateToken: "d".repeat(64) } });
  expect(await f.form.save(review)).toBe(false);
  expect(f.save).not.toHaveBeenCalled();
});
test("remote protection expiry and closure reject execution without losing authored drafts", async () => {
  const f = fixture();
  await f.form.inspect();
  const review = f.form.selectReview()!;
  review.page.expiresAt = new Date(Date.now() - 1).toISOString();
  f.form.expire(review);
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_EXPIRED_REVIEW");
  expect(await f.form.save(review)).toBe(false);
  f.form.close();
  await f.form.inspect();
  expect(f.inspect).toHaveBeenCalledTimes(1);
  expect(f.form.getState().ref).toBe(f.page.ref);
});
test("remote protection unknown result consumes review and requires explicit fresh inspection", async () => {
  const f = fixture();
  await f.form.inspect();
  const review = f.form.selectReview()!;
  f.save.mockRejectedValueOnce(new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"));
  expect(await f.form.save(review)).toBe(false);
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(await f.form.save(review)).toBe(false);
  expect(f.save).toHaveBeenCalledTimes(1);
  await f.form.inspect();
  expect(await f.form.save(f.form.selectReview()!)).toBe(true);
  expect(f.save).toHaveBeenCalledTimes(2);
});
