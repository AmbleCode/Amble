import { describe, expect, test } from "vitest";
import { emptyDotsData, readDotsData, recoverDotsData } from "./model";

const space = (id: string) => ({ id, name: id, description: "" });
const bot = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  instructions: "x",
  spaceId: null,
  ...extra,
});
const page = (id: string, spaceId: string, parentId: string | null) => ({
  id,
  spaceId,
  parentId,
  title: id,
  content: "",
  revision: 1,
  updatedAt: 1,
});
const base = emptyDotsData();

describe("recoverDotsData", () => {
  test("returns null only when nothing usable can exist", () => {
    for (const value of [null, undefined, 7, "x", []]) expect(recoverDotsData(value)).toBeNull();
    expect(recoverDotsData({})).toEqual(emptyDotsData());
  });

  test("keeps a valid copy exactly as it is", () => {
    const valid = {
      ...base,
      spaces: [space("s1")],
      dots: [bot("b1", { spaceId: "s1", authorizedSpaceIds: ["s1"] })],
      projects: [{ id: "p1", name: "P", spaceId: "s1", dotIds: ["b1"] }],
      pages: [page("pg1", "s1", null), page("pg2", "s1", "pg1")],
    };
    expect(recoverDotsData(valid)).toEqual(readDotsData(valid));
  });

  test("clears references to rows that are gone and drops duplicates", () => {
    const repaired = recoverDotsData({
      ...base,
      spaces: [space("s1"), space("s1")],
      dots: [bot("b1"), bot("b1"), bot("b2")],
      projects: [
        { id: "p1", name: "P", spaceId: "gone", dotIds: ["b1", "b1", "missing", "b2"] },
        { id: "p1", name: "dup", spaceId: null, dotIds: [] },
      ],
      selectedSpaceId: "gone",
      selectedDotId: "gone",
      selectedPageId: "gone",
      selectedProjectId: "gone",
    })!;
    expect(repaired.spaces).toHaveLength(1);
    expect(repaired.dots.map((dot) => dot.id)).toEqual(["b1", "b2"]);
    expect(repaired.projects).toEqual([
      { id: "p1", name: "P", spaceId: null, dotIds: ["b1", "b2"] },
    ]);
    expect(repaired).toMatchObject({
      selectedSpaceId: null,
      selectedDotId: null,
      selectedPageId: null,
      selectedProjectId: null,
    });
  });

  test("never grants access: an unauthorized default Space is cleared, not added", () => {
    const repaired = recoverDotsData({
      ...base,
      spaces: [space("s1"), space("s2")],
      dots: [
        bot("revoked", { spaceId: "s1", authorizedSpaceIds: [] }),
        bot("gone", { spaceId: "missing", authorizedSpaceIds: ["s2", "missing", "s2"] }),
        bot("legacy", { spaceId: "s1" }),
      ],
    })!;
    const byId = Object.fromEntries(repaired.dots.map((dot) => [dot.id, dot]));
    expect(byId.revoked).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
    expect(byId.gone).toMatchObject({ spaceId: null, authorizedSpaceIds: ["s2"] });
    expect(byId.legacy.spaceId).toBe("s1");
    expect(byId.legacy.authorizedSpaceIds).toBeUndefined();
  });

  test("keeps pages whose Space exists and breaks broken parent links", () => {
    const repaired = recoverDotsData({
      ...base,
      spaces: [space("s1"), space("s2")],
      pages: [
        page("orphan-space", "gone", null),
        page("a", "s1", "b"),
        page("b", "s1", "a"),
        page("cross", "s1", "other-space-page"),
        page("other-space-page", "s2", null),
        page("missing-parent", "s1", "nope"),
        page("ok", "s1", "missing-parent"),
      ],
    })!;
    const byId = Object.fromEntries(repaired.pages.map((entry) => [entry.id, entry]));
    expect(byId["orphan-space"]).toBeUndefined();
    expect([byId.a.parentId, byId.b.parentId].filter((parent) => parent === null)).toHaveLength(1);
    expect(byId.cross.parentId).toBeNull();
    expect(byId["missing-parent"].parentId).toBeNull();
    expect(byId.ok.parentId).toBe("missing-parent");
    expect(() => readDotsData(repaired)).not.toThrow();
  });

  test("keeps the last chat each bot was showing through repair", () => {
    const repaired = recoverDotsData({
      ...base,
      dots: [bot("b1")],
      chats: [
        {
          draftId: "c1",
          dotId: "b1",
          pageId: null,
          title: "Saved",
          createdAt: 1,
          serverId: null,
          workspaceId: null,
          agentId: null,
        },
      ],
      lastChatByDot: { b1: "c1", gone: "c1" },
    })!;
    expect(repaired.lastChatByDot).toEqual({ b1: "c1" });
  });

  test("drops unknown keys a newer computer may add, and keeps the row", () => {
    const repaired = recoverDotsData({
      ...base,
      dots: [bot("b1", { addedByNewerComputer: { x: 1 } })],
    })!;
    expect(repaired.dots).toHaveLength(1);
    expect(repaired.dots[0]).not.toHaveProperty("addedByNewerComputer");
  });

  test("a row that cannot be valid is dropped and one bad scalar falls back to its default", () => {
    const repaired = recoverDotsData({
      ...base,
      dots: [bot("good"), { id: "bad", name: 5 }],
      layout: "carousel",
      tab: "spaces",
      query: "kept",
    })!;
    expect(repaired.dots.map((dot) => dot.id)).toEqual(["good"]);
    expect(repaired).toMatchObject({ layout: "grid", tab: "spaces", query: "kept" });
  });
});
