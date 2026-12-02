import { expect, it, vi } from "vitest";
import type { Page } from "../model";
import type { SongPage } from "@getpaseo/protocol/song-pages";
import { createBotsPageConflictReview } from "./conflict-review-model";

const local: Page = {
  id: "page",
  spaceId: "local-space",
  parentId: null,
  title: "Device title",
  content: "Keep my device draft",
  revision: 4,
  updatedAt: 1,
  sharedBase: {
    serverId: "host",
    spaceId: "remote-space",
    title: "Base",
    content: "Original",
    parentId: null,
    revision: 1,
  },
};
const remote: SongPage = {
  id: "page",
  spaceId: "remote-space",
  parentId: null,
  title: "Computer title",
  content: "Computer text",
  revision: 2,
  updatedAt: 2,
  source: null,
};
function fixture() {
  let current = true;
  const readPage = vi.fn(async (_page: Page) => remote);
  const loadReviewed = vi.fn(async (_page: Page, _revision: number) => undefined);
  const model = createBotsPageConflictReview({ readPage, loadReviewed, current: () => current });
  return {
    model,
    readPage,
    loadReviewed,
    changeLocal: () => {
      current = false;
    },
    ready: async () => {
      await vi.waitFor(() => expect(model.getSnapshot().status).toBe("ready"));
    },
  };
}
it("reads only visible explicitly linked pages and never loads before a completed comparison", async () => {
  const f = fixture();
  f.model.inspect(local, false);
  expect(f.readPage).not.toHaveBeenCalled();
  expect(await f.model.apply(0)).toBe(false);
  expect(f.loadReviewed).not.toHaveBeenCalled();
  f.model.inspect(local, true);
  await f.ready();
  expect(f.model.getSnapshot()).toMatchObject({ local, remote, status: "ready" });
  expect(f.loadReviewed).not.toHaveBeenCalled();
  const g = fixture();
  g.model.inspect({ ...local, sharedBase: undefined }, true);
  await vi.waitFor(() => expect(g.model.getSnapshot().status).toBe("error"));
  expect(g.readPage).not.toHaveBeenCalled();
});
it("requires both the exact reviewed ticket and an unchanged current local draft before overwrite", async () => {
  const f = fixture();
  f.model.inspect(local, true);
  await f.ready();
  const old = f.model.getSnapshot().reviewId;
  await f.model.refresh();
  expect(await f.model.apply(old)).toBe(false);
  expect(f.loadReviewed).not.toHaveBeenCalled();
  const g = fixture();
  g.model.inspect(local, true);
  await g.ready();
  g.changeLocal();
  expect(await g.model.apply(g.model.getSnapshot().reviewId)).toBe(false);
  expect(g.loadReviewed).not.toHaveBeenCalled();
  expect(g.model.getSnapshot().local?.content).toBe(local.content);
});
it("wrong scope and late revoked reads cannot become a reviewable version", async () => {
  const f = fixture();
  f.readPage.mockResolvedValue({ ...remote, spaceId: "foreign" });
  f.model.inspect(local, true);
  await vi.waitFor(() => expect(f.model.getSnapshot().code).toBe("DOTS_HOST_RESPONSE_INVALID"));
  expect(f.model.getSnapshot().remote).toBeNull();
  const g = fixture();
  g.readPage.mockImplementation(async () => {
    g.changeLocal();
    return remote;
  });
  g.model.inspect(local, true);
  await vi.waitFor(() => expect(g.model.getSnapshot().code).toBe("DOTS_PAGE_REVIEW_CHANGED"));
  expect(g.model.getSnapshot().remote).toBeNull();
});
it("a late hidden read is ignored and canonical load failures retain the original exportable draft without retry", async () => {
  const f = fixture();
  let resolve: (value: SongPage) => void = () => undefined;
  f.readPage.mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  f.model.inspect(local, true);
  f.model.inspect(local, false);
  resolve(remote);
  await Promise.resolve();
  await Promise.resolve();
  expect(f.model.getSnapshot().remote).toBeNull();
  const g = fixture();
  g.model.inspect(local, true);
  await g.ready();
  g.loadReviewed.mockRejectedValue(Error("DOTS_PAGE_CONFLICT"));
  expect(await g.model.apply(g.model.getSnapshot().reviewId)).toBe(false);
  expect(g.model.getSnapshot()).toMatchObject({
    status: "error",
    preservedDraft: local,
    code: "DOTS_PAGE_CONFLICT",
  });
  expect(await g.model.apply(g.model.getSnapshot().reviewId)).toBe(false);
  expect(g.loadReviewed).toHaveBeenCalledOnce();
});
it("a legitimate parent rerender during apply cannot replay or invalidate its own confirmed replacement", async () => {
  const f = fixture();
  f.model.inspect(local, true);
  await f.ready();
  f.loadReviewed.mockImplementation(async (source, expected) => {
    expect(source).toEqual(local);
    expect(expected).toBe(2);
    f.model.inspect({ ...local, revision: 5, content: remote.content }, true);
  });
  expect(await f.model.apply(f.model.getSnapshot().reviewId)).toBe(true);
  expect(f.readPage).toHaveBeenCalledOnce();
  expect(f.model.getSnapshot().status).toBe("applied");
});
it("uncertain post-replacement save is explicit and never invites replaying the old review", async () => {
  const f = fixture();
  f.model.inspect(local, true);
  await f.ready();
  f.loadReviewed.mockImplementation(async () => {
    f.changeLocal();
    throw Error("DOTS_SAVE_REQUIRED");
  });
  expect(await f.model.apply(f.model.getSnapshot().reviewId)).toBe(false);
  expect(f.model.getSnapshot()).toMatchObject({
    status: "error",
    preservedDraft: local,
    code: "DOTS_PAGE_REVIEW_UNCERTAIN",
  });
  expect(await f.model.apply(f.model.getSnapshot().reviewId)).toBe(false);
  expect(f.loadReviewed).toHaveBeenCalledOnce();
});
