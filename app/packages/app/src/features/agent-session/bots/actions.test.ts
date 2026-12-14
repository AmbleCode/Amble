import { expect, test, vi } from "vitest";
import {
  acknowledgePageShare,
  addDot,
  addPage,
  addBotsProject,
  addSpace,
  createPageActions,
  editPage,
  removeDot,
  removeBotsProject,
  restoreDot,
  setMessageOrder,
  importHostPages,
  setDefaultSpace,
  setBotSpaceAccess,
  botsPageShareRequest,
  stagePageShare,
  setComputerBinding,
} from "./actions";
import { emptyDotsData, readDotsData, type DotsData } from "./model";
import type { BotPage, BotPagesRequest, BotPagesResult } from "@getpaseo/protocol/bot-pages";

function fixture() {
  const data = addDot(addPage(addSpace(emptyDotsData(), "s"), "p", "s", null, 1), "d", {
    name: "Writer",
    instructions: "",
  });
  return {
    ...data,
    spaces: [{ ...data.spaces[0], hostBinding: { serverId: "host", spaceId: "s" } }],
    dots: [{ ...data.dots[0], spaceId: "s" }],
  };
}
const remote: BotPage = {
  id: "p",
  spaceId: "s",
  parentId: null,
  title: "Computer page",
  content: "Shared content",
  revision: 4,
  updatedAt: 5,
  source: { agentId: "agent", kind: "agent" },
};

test("revoking Space clears the default without selecting a new one or changing notes", () => {
  const data = fixture();
  const next = setBotSpaceAccess(data, "d", "s", false);
  expect(next.dots[0]).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
  expect(next.pages).toBe(data.pages);
  expect(readDotsData(next)).toEqual(next);
});
test("clearing a legacy default preserves its authorized Space instead of silently revoking it", () => {
  const data = fixture();
  expect(data.dots[0].authorizedSpaceIds).toBeUndefined();
  const next = setDefaultSpace(data, "d", null);
  expect(next.dots[0]).toMatchObject({ spaceId: null, authorizedSpaceIds: ["s"] });
  expect(next.pages).toBe(data.pages);
  expect(() => setDefaultSpace(data, "d", "unapproved")).toThrow("DOTS_PAGE_SCOPE_DENIED");
});
test("host import does not overwrite a device-only page with the same ID", () => {
  const data = fixture();
  const result = importHostPages(data, "s", "host", [remote]);
  expect(result.conflicts).toEqual(["p"]);
  expect(result.data.pages[0]).toBe(data.pages[0]);
  expect(() => importHostPages(data, "s", "other", [remote])).toThrow("DOTS_HOST_SCOPE_DENIED");
  expect(() => importHostPages(data, "s", "host", [{ ...remote, spaceId: "other" }])).toThrow(
    "DOTS_HOST_SCOPE_DENIED",
  );
});
test("new host pages retain source and refreshed shared pages preserve conflicting device edits", () => {
  const initial = { ...fixture(), pages: [] };
  const imported = importHostPages(initial, "s", "host", [remote]);
  expect(imported.conflicts).toEqual([]);
  expect(imported.data.pages[0]).toMatchObject({
    content: "Shared content",
    sharedBase: { revision: 4, serverId: "host" },
    provenance: { agentId: "agent", serverId: "host" },
  });
  const edited = editPage(imported.data, "p", { content: "My unsaved-to-host draft" }, 7);
  const conflict = importHostPages(edited, "s", "host", [
    { ...remote, revision: 5, content: "Other edit" },
  ]);
  expect(conflict.conflicts).toEqual(["p"]);
  expect(conflict.data.pages[0].content).toBe("My unsaved-to-host draft");
  expect(
    importHostPages(imported.data, "s", "host", [{ ...remote, revision: 5, content: "Other edit" }])
      .data.pages[0].content,
  ).toBe("Other edit");
});
test("sharing stages one durable exact request and retries it after typing new local content", () => {
  const staged = stagePageShare(fixture(), "p", "request");
  expect(botsPageShareRequest(staged.pages[0])).toMatchObject({
    action: "create_page",
    requestId: "request",
    pageId: "p",
    spaceId: "s",
    content: "",
  });
  const edited = editPage(staged, "p", { content: "Typed while request pending" }, 8);
  const retried = stagePageShare(edited, "p", "must-not-replace-request");
  expect(retried).toBe(edited);
  expect(botsPageShareRequest(retried.pages[0])).toMatchObject({
    requestId: "request",
    content: "",
  });
  const acknowledged = acknowledgePageShare(retried, "p", "request", remote);
  expect(acknowledged.pages[0]).toMatchObject({
    content: "Typed while request pending",
    sharedBase: { revision: 4 },
  });
  expect(acknowledged.pages[0].pendingShare).toBeUndefined();
  const next = stagePageShare(acknowledged, "p", "second");
  expect(botsPageShareRequest(next.pages[0])).toMatchObject({
    action: "edit_page",
    expectedRevision: 4,
    requestId: "second",
    content: "Typed while request pending",
  });
});
test("cannot share child content until its parent was explicitly shared", () => {
  const data = addPage(fixture(), "child", "s", "p", 2);
  expect(() => stagePageShare(data, "child", "request")).toThrow("DOTS_SHARE_PARENT_FIRST");
  const parent = acknowledgePageShare(
    stagePageShare(data, "p", "parent-request"),
    "p",
    "parent-request",
    remote,
  );
  expect(
    botsPageShareRequest(stagePageShare(parent, "child", "child-request").pages[1]),
  ).toMatchObject({ parentId: "p" });
});

function workflowFixture() {
  let data: DotsData = fixture();
  const request = vi.fn(
    async (_serverId: string, _request: BotPagesRequest): Promise<BotPagesResult> => {
      throw new Error("unavailable");
    },
  );
  let sequence = 0;
  const ops = {
    getData: () => data,
    change: (update: (data: DotsData) => DotsData) => {
      data = readDotsData(update(data));
      return true;
    },
    save: vi.fn(async () => {}),
    createId: () => `request-${++sequence}`,
    request,
    supports: () => true,
    isCurrent: () => true,
    notify: vi.fn(),
  };
  return { ops, actions: createPageActions(ops) };
}
test("reviewed computer replacement rejects changed remote or local revisions and Space relinks", async () => {
  const { ops, actions } = workflowFixture();
  ops.request.mockResolvedValue({ type: "page", page: remote });
  const original = ops.getData().pages[0];
  expect(await actions.readLatestPage(original)).toEqual(remote);
  await expect(actions.loadLatestPage(original, remote.revision - 1)).rejects.toThrow(
    "DOTS_PAGE_REVIEW_CHANGED",
  );
  expect(ops.getData().pages[0]).toEqual(original);
  ops.request.mockImplementation(async () => {
    ops.change((current) => ({
      ...current,
      spaces: [{ ...current.spaces[0], hostBinding: { serverId: "other", spaceId: "s" } }],
    }));
    return { type: "page", page: remote };
  });
  await expect(actions.loadLatestPage(original, remote.revision)).rejects.toThrow(
    "DOTS_HOST_SCOPE_CHANGED",
  );
  expect(ops.getData().pages[0]).toEqual(original);
  ops.change((current) => editPage(current, original.id, { content: "New edit" }, 8));
  await expect(actions.loadLatestPage(original, remote.revision)).rejects.toThrow(
    "DOTS_PAGE_CHANGED",
  );
});

test.each(["serverId", "spaceId", "workspaceId"] as const)(
  "computer replacement preserves the device draft when %s changes during the preflight save",
  async (field) => {
    const { ops, actions } = workflowFixture();
    const original = ops.getData().pages[0];
    let complete!: () => void;
    ops.save.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
    const pending = actions.loadLatestPage(original, remote.revision);
    ops.change((current) => ({
      ...current,
      spaces: current.spaces.map((space) => ({
        ...space,
        hostBinding: { ...space.hostBinding!, [field]: "changed" },
      })),
    }));
    complete();
    await expect(pending).rejects.toThrow("DOTS_HOST_SCOPE_CHANGED");
    expect(ops.request).not.toHaveBeenCalled();
    expect(ops.getData().pages[0]).toEqual(original);
  },
);

test("computer replacement rejects a reviewed page whose saved host no longer matches its Space", async () => {
  const { ops, actions } = workflowFixture();
  ops.change((data) => ({
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      sharedBase: {
        serverId: "different",
        spaceId: "s",
        revision: remote.revision,
        title: remote.title,
        content: remote.content,
        parentId: remote.parentId,
      },
    })),
  }));
  const original = ops.getData().pages[0];
  await expect(actions.loadLatestPage(original, remote.revision)).rejects.toThrow(
    "DOTS_HOST_SCOPE_CHANGED",
  );
  expect(ops.save).not.toHaveBeenCalled();
  expect(ops.request).not.toHaveBeenCalled();
  expect(ops.getData().pages[0]).toEqual(original);
});

test("hiding the Bots page while its save is held prevents a reviewed replacement", async () => {
  const { ops, actions } = workflowFixture();
  let visible = true;
  let complete!: () => void;
  ops.isCurrent = () => visible;
  ops.save.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const original = ops.getData().pages[0];
  const pending = actions.loadLatestPage(original, remote.revision);
  visible = false;
  complete();
  await expect(pending).rejects.toThrow("DOTS_HOST_SCOPE_CHANGED");
  expect(ops.request).not.toHaveBeenCalled();
  expect(ops.getData().pages[0]).toEqual(original);
});
test("real share workflow checkpoints exact payload before network and recovers lost response without new write identity", async () => {
  const { ops, actions } = workflowFixture();
  const effects: string[] = [];
  ops.save.mockImplementation(async () => {
    effects.push("save");
  });
  ops.request.mockImplementation(async (_serverId, request) => {
    effects.push(request.action);
    if (request.action === "create_page") throw new Error("lost response");
    return { type: "page", page: remote };
  });
  await expect(actions.sharePage(ops.getData().pages[0])).rejects.toThrow("lost response");
  const first = ops.request.mock.calls[0][1];
  expect(effects).toEqual(["save", "create_page"]);
  ops.change((data) => editPage(data, "p", { content: "Newer draft" }, 8));
  ops.request.mockImplementation(async (_serverId, request) =>
    request.action === "create_page"
      ? {
          type: "receipt",
          receipt: {
            requestId: "request-1",
            digest: "a".repeat(64),
            kind: "created",
            spaceId: "s",
            pageId: "p",
            revision: 1,
            deleted: false,
          },
        }
      : { type: "page", page: remote },
  );
  await actions.sharePage(ops.getData().pages[0]);
  expect(ops.request.mock.calls[1][1]).toEqual(first);
  expect(ops.getData().pages[0]).toMatchObject({
    content: "Newer draft",
    sharedBase: { revision: 4 },
  });
});
test("deleting a Bot deletes its schedules on the owning computer before removing the row", async () => {
  const { ops } = workflowFixture();
  ops.change((current) => ({
    ...current,
    dots: [
      {
        ...current.dots[0]!,
        computerBinding: { serverId: "host", workspaceId: "w", source: null },
      },
    ],
  }));
  ops.request.mockResolvedValue({ type: "bindings", bindings: [] });
  const removeBot = vi.fn(async () => ({ removed: true, deletedSchedules: 2 }));
  const actions = createPageActions({ ...ops, removeBot });
  await actions.deleteSpecialist(ops.getData().dots[0]!);
  expect(removeBot).toHaveBeenCalledWith("host", "d");
  expect(ops.getData().dots).toEqual([]);
});

test("deleting a Bot refuses when a computer that owns it is unreachable", async () => {
  const { ops } = workflowFixture();
  ops.change((current) => ({
    ...current,
    dots: [
      {
        ...current.dots[0]!,
        computerBinding: { serverId: "host", workspaceId: "w", source: null },
      },
    ],
  }));
  const removeBot = vi.fn(async () => ({ removed: true, deletedSchedules: 0 }));
  const actions = createPageActions({ ...ops, supports: () => false, removeBot });
  await expect(actions.deleteSpecialist(ops.getData().dots[0]!)).rejects.toThrow(
    "DOTS_HOST_UNAVAILABLE",
  );
  expect(removeBot).not.toHaveBeenCalled();
  expect(ops.getData().dots).toHaveLength(1);
});

test("a switched-off computer holding another Bot's Space blocks neither removal nor access", async () => {
  const { ops } = workflowFixture();
  ops.change((current) => ({
    ...current,
    spaces: [
      ...current.spaces,
      {
        id: "other",
        name: "Other",
        description: "",
        hostBinding: { serverId: "laptop", spaceId: "other" },
      },
    ],
  }));
  ops.request.mockImplementation(async (serverId) => {
    if (serverId === "laptop") throw new Error("unavailable");
    return { type: "bindings", bindings: [] };
  });
  const actions = createPageActions({ ...ops, supports: (serverId) => serverId !== "laptop" });
  await actions.setSpaceAccess(ops.getData().dots[0]!, "s", false);
  await actions.setSpaceAccess(ops.getData().dots[0]!, "s", true);
  await actions.deleteSpecialist(ops.getData().dots[0]!);
  expect(ops.getData().dots).toEqual([]);
});

test("offline grant revocation never changes local scope or reports success", async () => {
  const { ops, actions } = workflowFixture();
  await expect(actions.setSpaceAccess(ops.getData().dots[0], "s", false)).rejects.toThrow(
    "unavailable",
  );
  expect(ops.getData().dots[0].spaceId).toBe("s");
  expect(ops.notify).not.toHaveBeenCalled();
});
test("page imports happen only after explicit host request and preserve colliding device notes", async () => {
  const { ops, actions } = workflowFixture();
  expect(ops.request).not.toHaveBeenCalled();
  ops.request.mockImplementation(async (_serverId, request) =>
    request.action === "list_pages"
      ? { type: "pages", pages: [remote] }
      : { type: "page", page: remote },
  );
  await actions.refreshSpace("s");
  expect(ops.getData().pages[0].content).toBe("");
  expect(ops.notify).toHaveBeenCalledWith(expect.stringContaining("DOTS_PAGE_CONFLICT"));
});

test("explicit computer association changes only that specialist and never links its device notes or profile", () => {
  const data = fixture();
  const selected = setComputerBinding(data, "d", {
    serverId: "other-computer",
    workspaceId: "explicit-workspace",
    source: { kind: "device-browser", browserId: "existing-browser" },
  });
  expect(selected.dots[0]).toMatchObject({
    spaceId: "s",
    computerBinding: { serverId: "other-computer", workspaceId: "explicit-workspace" },
  });
  expect(selected.spaces).toBe(data.spaces);
  expect(selected.pages).toBe(data.pages);
  expect(selected.chats).toBe(data.chats);
  expect(selected.tasks).toBe(data.tasks);
  expect(readDotsData(selected)).toEqual(selected);
  expect(setComputerBinding(selected, "d", null).dots[0].computerBinding).toBeNull();
  expect(() =>
    setComputerBinding(data, "d", {
      serverId: "host",
      workspaceId: null,
      source: { kind: "device-browser", browserId: "browser" },
    }),
  ).toThrow();
});

test("Messages order is device-only, ignores unknown rows and follows removals", () => {
  const data = setMessageOrder(
    addBotsProject(addDot(addDot(emptyDotsData(), "one"), "two"), "project"),
    ["project:project", "bot:one", "bot:one", "bot:missing"],
  );
  expect(data.messageOrder).toEqual(["project:project", "bot:one"]);
  expect(readDotsData(data)).toEqual(data);
  expect(removeDot(data, "one").messageOrder).toEqual(["project:project"]);
  expect(removeBotsProject(data, "project").messageOrder).toEqual(["bot:one"]);
  expect(setMessageOrder(data, ["project:project", "bot:two"]).tasks).toBe(data.tasks);
  expect(setMessageOrder(data, []).messageOrder).toBeUndefined();
});

test("a removed bot is kept for Memories & research and restores as it was", () => {
  const base = addDot(emptyDotsData(), "d", { name: "Scout", instructions: "Research." });
  const removed = removeDot(base, "d");
  expect(removed.dots).toHaveLength(0);
  expect(removed.removedDots?.map((entry) => entry.dot.id)).toEqual(["d"]);
  expect(readDotsData(JSON.parse(JSON.stringify(removed))).removedDots).toHaveLength(1);

  const restored = restoreDot(removed, "d");
  expect(restored.dots.map((dot) => [dot.id, dot.name, dot.instructions])).toEqual([
    ["d", "Scout", "Research."],
  ]);
  expect(restored.removedDots).toEqual([]);
  // Restoring something that is not in the removed list changes nothing.
  expect(restoreDot(restored, "missing")).toBe(restored);
});

test("restoring drops a Space that no longer exists and a live id leaves the removed list", () => {
  const withSpace = addDot(addSpace(emptyDotsData(), "s"), "d", {
    name: "Scout",
    instructions: "",
  });
  const linked = setDefaultSpace(setBotSpaceAccess(withSpace, "d", "s", true), "d", "s");
  const removed = removeDot(linked, "d");
  const withoutSpace = { ...removed, spaces: [] };
  expect(restoreDot(withoutSpace, "d").dots[0]?.spaceId).toBeNull();
  // A stale entry whose id is live again is ignored when saved data is read back.
  const stale = { ...removed, dots: linked.dots };
  expect(readDotsData(JSON.parse(JSON.stringify(stale))).removedDots).toEqual([]);
});
