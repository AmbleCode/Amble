import { expect, it, vi } from "vitest";
import { emptyDotsData, readDotsData } from "../model";
import { prepareBotsRestore, SONG_BACKUP_MAX_CHARACTERS } from "./model";
import { createBotsRestoreController, type BotsRestorePorts } from "./controller";

it("remaps Bots project Space and multiple bot assignments to imported device copies", () => {
  const incoming = {
    ...backup(),
    projects: [{ id: "project", name: "Research", spaceId: "space", dotIds: ["dot"] }],
  };
  let sequence = 0;
  const current = {
    ...emptyDotsData(),
    projects: [{ id: "retained", name: "Keep", spaceId: null, dotIds: [] }],
  };
  const plan = prepareBotsRestore(current, JSON.stringify(incoming), () => `new-${++sequence}`);
  expect(plan.data.projects?.[0]).toStrictEqual(current.projects[0]);
  expect(plan.data.projects?.[1]).toEqual({
    id: expect.stringMatching(/^new-/),
    name: "Research",
    spaceId: plan.data.spaces[0].id,
    dotIds: [plan.data.dots[0].id],
  });
  expect(plan.importedIds).toContain(plan.data.projects![1].id);
  expect(plan.added.projects).toBe(1);
  expect(plan.data.spaces[0].hostBinding).toBeUndefined();
  expect(plan.data.chats).toEqual([]);
  expect(readDotsData(plan.data)).toEqual(plan.data);
});

function backup() {
  return {
    ...emptyDotsData(),
    spaces: [
      {
        id: "space",
        name: "Source Space",
        description: "Description",
        hostBinding: { serverId: "host", spaceId: "remote" },
      },
    ],
    dots: [
      {
        id: "dot",
        name: "Researcher",
        instructions: "Preserve instructions",
        spaceId: "space",
        policy: { research: true, memory: true, learning: true, connectedApps: true },
        modelBinding: { serverId: "host", provider: "provider", model: "selected-model" },
        computerBinding: { serverId: "host", workspaceId: null, source: null },
      },
    ],
    pages: [
      {
        id: "page",
        spaceId: "space",
        parentId: null,
        title: "Source page",
        content: "Draft text",
        revision: 7,
        updatedAt: 10,
        sharedBase: {
          serverId: "host",
          spaceId: "remote",
          title: "Source page",
          content: "Old shared text",
          parentId: null,
          revision: 2,
        },
        pendingShare: {
          serverId: "host",
          spaceId: "remote",
          requestId: "uncertain",
          expectedRevision: 2,
          title: "Source page",
          content: "Frozen write",
          parentId: null,
        },
      },
      {
        id: "child",
        spaceId: "space",
        parentId: "page",
        title: "Child",
        content: "Child text",
        revision: 1,
        updatedAt: 1,
      },
    ],
    tasks: { dot: "Unsent source task" },
    taskSources: { dot: "https://example.com/docs" },
    chats: [
      {
        draftId: "canonical-draft",
        dotId: "dot",
        pageId: "page",
        title: "Linked chat",
        createdAt: 1,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "agent",
      },
    ],
  };
}
const ids = () => {
  let id = 0;
  return () => `restored-${++id}`;
};
it("imports fresh device copies preserving existing drafts, source hierarchy/tasks/model choices, without restoring authority", () => {
  const current = readDotsData({
    ...emptyDotsData(),
    spaces: [{ id: "space", name: "Current", description: "" }],
    dots: [{ id: "dot", name: "Current specialist", instructions: "", spaceId: "space" }],
    tasks: { dot: "Keep current draft" },
    selectedDotId: "dot",
  });
  const plan = prepareBotsRestore(current, JSON.stringify(backup()), ids());
  expect(plan.data.tasks.dot).toBe("Keep current draft");
  expect(plan.data.selectedDotId).toBe("dot");
  expect(plan.added).toEqual({ spaces: 1, dots: 1, pages: 2, taskDrafts: 1 });
  expect(plan.excluded).toEqual({
    chatLinks: 1,
    linkedSpaces: 1,
    sharedPages: 1,
    pendingOperations: 1,
  });
  const importedDot = plan.data.dots[1];
  const importedPages = plan.data.pages;
  expect(importedDot.modelBinding?.model).toBe("selected-model");
  expect(importedDot.computerBinding).toBeUndefined();
  expect(Object.values(importedDot.policy!)).toEqual([false, false, false, false]);
  expect(plan.data.tasks[importedDot.id]).toBe("Unsent source task");
  expect(plan.data.taskSources?.[importedDot.id]).toBe("https://example.com/docs");
  expect(importedPages[1].parentId).toBe(importedPages[0].id);
  expect(importedPages[0].content).toBe("Draft text");
  expect(importedPages[0].sharedBase).toBeUndefined();
  expect(importedPages[0].pendingShare).toBeUndefined();
  expect(plan.data.chats).toEqual(current.chats);
  expect(plan.data.spaces[1].hostBinding).toBeUndefined();
});
it("strictly rejects malformed, cyclic, unsupported and oversized backups before producing a plan", () => {
  for (const raw of [
    "{broken",
    JSON.stringify({ ...backup(), version: 2 }),
    JSON.stringify({ ...backup(), extra: true }),
    JSON.stringify({ ...backup(), pages: [{ ...backup().pages[0], parentId: "page" }] }),
  ])
    expect(() => prepareBotsRestore(emptyDotsData(), raw, ids())).toThrow("DOTS_RESTORE_INVALID");
  expect(() =>
    prepareBotsRestore(emptyDotsData(), " ".repeat(SONG_BACKUP_MAX_CHARACTERS + 1), ids()),
  ).toThrow("DOTS_RESTORE_LIMIT");
  expect(() =>
    prepareBotsRestore(emptyDotsData(), JSON.stringify(backup()), () => "duplicate"),
  ).toThrow("DOTS_RESTORE_INVALID");
});
function fixture() {
  let data = emptyDotsData();
  let status: "saved" | "error" = "saved";
  let current = true;
  const change = vi.fn((update: Parameters<BotsRestorePorts["change"]>[0]) => {
    data = readDotsData(update(data));
    return true;
  });
  const flush = vi.fn(async () => undefined);
  const ports = {
    getSnapshot: () => ({ data, ready: true, status, code: null }),
    change,
    flush,
    createId: ids(),
    isCurrent: () => current,
  };
  const model = createBotsRestoreController(ports);
  model.edit(JSON.stringify(backup()));
  return {
    model,
    ports,
    change,
    flush,
    editExisting: () => {
      data = { ...data, query: "Newer user edit" };
    },
    failSave: () => {
      status = "error";
    },
    saved: () => {
      status = "saved";
    },
    hide: () => {
      current = false;
    },
  };
}
it("review performs no writes, changing source invalidates review, and newer existing edits fence application", async () => {
  const f = fixture();
  expect(f.model.review()).toBe(true);
  expect(f.change).not.toHaveBeenCalled();
  expect(f.flush).not.toHaveBeenCalled();
  f.editExisting();
  expect(await f.model.apply()).toBe(false);
  expect(f.model.getSnapshot().code).toBe("DOTS_RESTORE_STALE");
  expect(f.change).not.toHaveBeenCalled();
  f.model.edit("invalid");
  expect(f.model.getSnapshot().plan).toBeNull();
  expect(f.model.review()).toBe(false);
  expect(f.model.getSnapshot().text).toBe("invalid");
});
it("uncertain save retains imported drafts and retries only persistence, never a second import", async () => {
  const f = fixture();
  f.model.review();
  f.flush.mockImplementationOnce(async () => {
    f.failSave();
  });
  expect(await f.model.apply()).toBe(false);
  expect(f.model.getSnapshot()).toMatchObject({
    code: "DOTS_RESTORE_SAVE_UNCONFIRMED",
    savePending: true,
  });
  expect(f.ports.getSnapshot().data.pages).toHaveLength(2);
  expect(f.change).toHaveBeenCalledTimes(1);
  f.saved();
  expect(await f.model.retrySave()).toBe(true);
  expect(f.change).toHaveBeenCalledTimes(1);
  expect(f.model.getSnapshot().status).toBe("saved");
});
it("hidden confirmation cannot apply and a save completing while hidden recovers as uncertain on reopen", async () => {
  const f = fixture();
  f.model.review();
  f.model.setActive(false);
  expect(await f.model.apply()).toBe(false);
  expect(f.change).not.toHaveBeenCalled();
  f.model.setActive(true);
  f.flush.mockImplementationOnce(async () => {
    f.model.setActive(false);
  });
  expect(await f.model.apply()).toBe(false);
  f.model.setActive(true);
  expect(f.model.getSnapshot()).toMatchObject({
    status: "error",
    savePending: true,
    code: "DOTS_RESTORE_SAVE_UNCONFIRMED",
  });
});
