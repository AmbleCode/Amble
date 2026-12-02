import { expect, test, vi } from "vitest";
import { openTagPublicationForm, type TagPublicationContext } from "./tag-publication-model";
const oid = "a".repeat(40);
function fixture() {
  let context: TagPublicationContext = {
    identity: "host:w:owner",
    unavailable: null,
    guard: { head: oid, stateToken: "b".repeat(64) },
  };
  const page = {
    workspaceId: "w",
    action: "tagPublish" as const,
    remote: "origin",
    ref: "refs/tags/v1",
    localOid: oid,
    remoteOid: null as string | null,
    reviewToken: "opaque",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    eligibility: "ready" as const,
  };
  const inspect = vi.fn(async () => page);
  const publish = vi.fn(async () => true);
  const form = openTagPublicationForm({ context: () => context, inspect, publish });
  form.setField("remote", "origin");
  form.setField("ref", "refs/tags/v1");
  return {
    form,
    inspect,
    publish,
    page,
    context: (patch: Partial<TagPublicationContext>) => {
      context = { ...context, ...patch };
    },
  };
}
test("inspection is explicit and drafts change the exact next request", async () => {
  const f = fixture();
  expect(f.inspect).not.toHaveBeenCalled();
  f.form.setField("ref", "refs/tags/v2");
  f.page.ref = "refs/tags/v2";
  await f.form.inspect();
  expect(f.inspect).toHaveBeenCalledWith("origin", "refs/tags/v2");
  expect(f.form.getState().review?.page.ref).toBe("refs/tags/v2");
});
test("Owner and capability denial prevents network dispatch", async () => {
  const f = fixture();
  for (const unavailable of [
    "GIT_TOOLS_OWNER_REQUIRED",
    "GIT_TOOLS_HOST_UPDATE_REQUIRED",
    "GIT_TOOLS_DENIED",
  ]) {
    f.context({ unavailable });
    await f.form.inspect();
    expect(f.form.getState().diagnostic).toBe(unavailable);
  }
  expect(f.inspect).not.toHaveBeenCalled();
});
test("partial ref edits never inspect the previous valid value", async () => {
  const f = fixture();
  f.form.setField("ref", "refs/tags/");
  await f.form.inspect();
  expect(f.inspect).not.toHaveBeenCalled();
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_INVALID_REQUEST");
});
test("late inspection cannot enter a new workspace or revoked view", async () => {
  const f = fixture();
  let resolve!: (page: typeof f.page) => void;
  f.inspect.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const task = f.form.inspect();
  f.context({ identity: "host:other:owner", unavailable: "GIT_TOOLS_DENIED" });
  resolve(f.page);
  await task;
  expect(f.form.getState().review).toBeNull();
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_DENIED");
  expect(f.form.getState().ref).toBe("refs/tags/v1");
});
test("existing remote tag is preserved and cannot be reviewed", async () => {
  const f = fixture();
  f.page.remoteOid = oid;
  await f.form.inspect();
  expect(f.form.getState().review).toBeNull();
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_REMOTE_REF_EXISTS");
  expect(f.publish).not.toHaveBeenCalled();
});
test("stale state, expired review and withdrawal block execution", async () => {
  const f = fixture();
  await f.form.inspect();
  const review = f.form.getState().review!;
  f.context({ guard: { ...review.guard, stateToken: "c".repeat(64) } });
  expect(await f.form.publish(review)).toBe(false);
  expect(f.publish).not.toHaveBeenCalled();
  f.context({ guard: review.guard });
  f.page.expiresAt = new Date(Date.now() - 1).toISOString();
  expect(await f.form.publish(review)).toBe(false);
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_EXPIRED_REVIEW");
  f.context({ unavailable: "GIT_TOOLS_OWNER_REQUIRED" });
  expect(await f.form.publish(review)).toBe(false);
  expect(f.publish).not.toHaveBeenCalled();
});
test("unknown effect consumes the observation and requires explicit fresh inspection", async () => {
  const f = fixture();
  f.publish.mockRejectedValueOnce(new Error("effect uncertain"));
  await f.form.inspect();
  const review = f.form.getState().review!;
  expect(await f.form.publish(review)).toBe(false);
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(await f.form.publish(review)).toBe(false);
  expect(f.publish).toHaveBeenCalledTimes(1);
  await f.form.inspect();
  expect(await f.form.publish(f.form.getState().review!)).toBe(true);
  expect(f.publish).toHaveBeenCalledTimes(2);
});
test("closing the owner ignores late inspection", async () => {
  const f = fixture();
  let resolve!: (page: typeof f.page) => void;
  f.inspect.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const task = f.form.inspect();
  f.form.close();
  resolve(f.page);
  await task;
  expect(f.form.getState().review).toBeNull();
});

test("expiry retires the exact review without clearing the typed selection", async () => {
  const f = fixture();
  await f.form.inspect();
  const review = f.form.getState().review!;
  f.page.expiresAt = new Date(Date.now() - 1).toISOString();
  expect(f.form.selectReview()).toBeNull();
  expect(f.form.getState().diagnostic).toBe("GIT_TOOLS_EXPIRED_REVIEW");
  f.form.expireReview(review);
  expect(f.form.getState().review).toBeNull();
  expect(f.form.getState().remote).toBe("origin");
  expect(f.form.getState().ref).toBe("refs/tags/v1");
});
