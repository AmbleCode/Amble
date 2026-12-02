import { expect, it, vi } from "vitest";
import { createPageActions, editPage, importHostPages, stagePageShare } from "../actions";
import { emptyDotsData, readDotsData, type DotsData } from "../model";
import type { SongPage, SongPagesRequest, SongPagesResult } from "@getpaseo/protocol/song-pages";
const remote: SongPage = {
  id: "page",
  spaceId: "host-space",
  title: "Shared",
  content: "Original",
  parentId: null,
  revision: 1,
  updatedAt: 1,
  source: null,
};
function data(): DotsData {
  return {
    ...emptyDotsData(),
    spaces: [
      {
        id: "space",
        name: "Space",
        description: "",
        hostBinding: { serverId: "computer", spaceId: "host-space" },
      },
    ],
  };
}
it("no-op and out-of-order reads never increment device revisions or replace a newer baseline", () => {
  const first = importHostPages(data(), "space", "computer", [remote]);
  expect(importHostPages(first.data, "space", "computer", [remote]).data).toBe(first.data);
  const newer = importHostPages(first.data, "space", "computer", [
    { ...remote, revision: 3, content: "Newer" },
  ]);
  expect(importHostPages(newer.data, "space", "computer", [remote]).data).toBe(newer.data);
  expect(
    importHostPages(first.data, "space", "computer", [
      { ...remote, content: "Impossible same-revision change" },
    ]).conflicts,
  ).toEqual(["page"]);
});
it("unchanged host revisions preserve local edits and pending identities without false conflicts", () => {
  const first = importHostPages(data(), "space", "computer", [remote]).data;
  const edited = editPage(first, "page", { content: "Device draft" }, 2);
  const staged = stagePageShare(edited, "page", "exact-unknown-write");
  const merged = importHostPages(staged, "space", "computer", [remote]);
  expect(merged.data).toBe(staged);
  expect(merged.conflicts).toEqual([]);
  expect(merged.pending).toEqual(["page"]);
  const conflict = importHostPages(staged, "space", "computer", [
    { ...remote, revision: 2, content: "Another device" },
  ]);
  expect(conflict.conflicts).toEqual(["page"]);
  expect(conflict.data.pages[0].pendingShare?.requestId).toBe("exact-unknown-write");
});
it("missing host pages become deletion knowledge while device-only/shared text and parent links survive", () => {
  const first = importHostPages(data(), "space", "computer", [remote]).data;
  const withLocal = {
    ...first,
    pages: [
      ...first.pages,
      {
        id: "local",
        spaceId: "space",
        parentId: "page",
        title: "Device only",
        content: "Keep",
        revision: 1,
        updatedAt: 1,
      },
    ],
  };
  const merged = importHostPages(withLocal, "space", "computer", []);
  expect(merged.missing).toEqual(["page"]);
  expect(merged.data).toBe(withLocal);
  expect(readDotsData(merged.data).pages).toHaveLength(2);
});
function fixture() {
  let current = importHostPages(data(), "space", "computer", [remote]).data;
  let live = true;
  const request = vi.fn(
    async (_server: string, input: SongPagesRequest): Promise<SongPagesResult> =>
      input.action === "list_pages"
        ? { type: "pages", pages: [remote] }
        : { type: "page", page: remote },
  );
  const save = vi.fn(async () => undefined);
  const ops = {
    getData: () => current,
    change: (update: (value: DotsData) => DotsData) => {
      current = readDotsData(update(current));
      return true;
    },
    save,
    createId: () => "request",
    request,
    supports: () => true,
    isCurrent: () => live,
    notify: vi.fn(),
  };
  return {
    ops,
    actions: createPageActions(ops),
    hide: () => {
      live = false;
    },
  };
}
it("a same-computer Space relink or hidden refresh cannot apply an old response", async () => {
  for (const hidden of [false, true]) {
    const f = fixture();
    const relink = (value: DotsData) => ({
      ...value,
      spaces: value.spaces.map((space) => ({
        ...space,
        hostBinding: { serverId: "computer", spaceId: "replacement" },
      })),
    });
    f.ops.request.mockImplementation(async () => {
      if (hidden) f.hide();
      else f.ops.change(relink);
      return { type: "pages", pages: [remote] };
    });
    expect(await f.actions.reconcileSpace("space")).toBeNull();
    expect(f.ops.save).not.toHaveBeenCalled();
  }
});
it("reports exact not-found during list/read as missing but never treats denial/network error as deletion", async () => {
  const f = fixture();
  f.ops.request.mockImplementation(async (_server, input) => {
    if (input.action === "list_pages")
      return { type: "pages", pages: [{ ...remote, revision: 2 }] };
    throw Error("SONG_PAGES_NOT_FOUND");
  });
  expect((await f.actions.reconcileSpace("space"))?.missingPageIds).toEqual(["page"]);
  expect(f.ops.getData().pages[0].content).toBe("Original");
  f.ops.request.mockImplementation(async () => {
    throw Error("SONG_PAGES_DENIED");
  });
  await expect(f.actions.reconcileSpace("space")).rejects.toThrow("SONG_PAGES_DENIED");
  expect(f.ops.getData().pages[0].content).toBe("Original");
});
it("unchanged metadata polls do not reread every full document or resave device storage", async () => {
  const f = fixture();
  expect((await f.actions.reconcileSpace("space"))?.changedPageIds).toEqual([]);
  expect(f.ops.request).toHaveBeenCalledTimes(1);
  expect(f.ops.request).toHaveBeenCalledWith("computer", {
    action: "list_pages",
    spaceId: "host-space",
  });
  expect(f.ops.save).not.toHaveBeenCalled();
});
