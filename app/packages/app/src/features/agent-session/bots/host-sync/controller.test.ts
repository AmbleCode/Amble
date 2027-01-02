import { expect, onTestFinished, test, vi } from "vitest";
import type { BotDocument, BotsRequest, BotsResult } from "@getpaseo/protocol/bots";
import { emptyDotsData, type DotsData } from "../model";
import { createDotsRepository, DOTS_STORAGE_KEY } from "../repository";
import { createHostSyncController, type HostSyncCache } from "./controller";
import { deviceDocument, emptyHostDocument } from "./document";

const bot = (id: string, name = id) => ({
  id,
  name,
  instructions: "Private instructions",
  spaceId: null,
});
const resetCounts = {
  conversations: 1,
  memories: 0,
  memoriesFormed: 0,
  schedules: 0,
  goals: 0,
  standingApprovals: 0,
  conversationsKept: 0,
};
function host(document = emptyHostDocument()) {
  let state = { type: "document" as const, generation: 1, document };
  const request = vi.fn(async (input: BotsRequest): Promise<BotsResult> => {
    if (input.action === "save") {
      if (input.expectedGeneration !== state.generation)
        return { type: "conflict", generation: state.generation };
      state = {
        type: "document",
        generation: state.generation + 1,
        document: structuredClone(input.document),
      };
    }
    if (input.action === "remove") {
      if (!state.document.bots.some((row) => row.id === input.botId))
        throw new Error("BOTS_NOT_SYNCED");
      if (input.expectedGeneration !== state.generation)
        return { type: "conflict", generation: state.generation };
      const nextDocument = {
        ...structuredClone(state.document),
        bots: state.document.bots.filter((row) => row.id !== input.botId),
        chats: state.document.chats.filter((row) => row.dotId !== input.botId),
      };
      state = { type: "document", generation: state.generation + 1, document: nextDocument };
      return {
        type: "removed",
        generation: state.generation,
        document: nextDocument,
        deletedSchedules: 1,
      };
    }
    if (input.action === "reset_plan")
      return { type: "reset_plan", botId: input.botId, counts: resetCounts };
    if (input.action === "reset") {
      if (input.expectedGeneration !== state.generation)
        return { type: "conflict", generation: state.generation };
      const nextDocument = {
        ...structuredClone(state.document),
        chats: state.document.chats.filter((row) => row.dotId !== input.botId),
      };
      state = { type: "document", generation: state.generation + 1, document: nextDocument };
      return {
        type: "reset",
        generation: state.generation,
        document: nextDocument,
        counts: resetCounts,
        savedTo: "reset-folder",
      };
    }
    return structuredClone(state);
  });
  return {
    request,
    read: () => state,
    change(next: BotDocument) {
      state = { type: "document", generation: state.generation + 1, document: next };
    },
  };
}
async function fixture(server = host(), initial: DotsData = emptyDotsData()) {
  vi.useFakeTimers();
  const values = new Map([[DOTS_STORAGE_KEY, JSON.stringify(initial)]]);
  const repository = createDotsRepository({
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      values.set(key, value);
    },
    removeItem: async (key) => {
      values.delete(key);
    },
  });
  await repository.load();
  let cache: HostSyncCache | null = null;
  let allowed = true;
  const backup = vi.fn(async () => {
    values.set("backup", JSON.stringify(repository.getSnapshot().data));
  });
  const controller = createHostSyncController({
    repository,
    serverId: "host",
    owns: () => true,
    current: () => allowed,
    request: server.request,
    load: async () => cache,
    save: async (value) => {
      cache = structuredClone(value);
    },
    backup,
  });
  onTestFinished(() => {
    controller.close();
    vi.useRealTimers();
  });
  return {
    repository,
    controller,
    server,
    values,
    backup,
    revoke: () => {
      allowed = false;
    },
    cache: () => cache,
  };
}

test("merges host bots, assignments and exact conversations with device bots, never uploading drafts or a device copy to a computer that has Bots", async () => {
  const document: BotDocument = {
    ...emptyHostDocument(),
    bots: [{ ...bot("remote"), spaceId: "space", avatar: { emoji: "🎵" }, identity: "Analyst" }],
    spaces: [{ id: "space", name: "Research", description: "Metadata only" }],
    projects: [{ id: "project", name: "Launch", spaceId: "space", dotIds: ["remote"] }],
    chats: [
      {
        draftId: "chat",
        dotId: "remote",
        pageId: null,
        title: "Research",
        createdAt: 1,
        serverId: "host",
        workspaceId: "work",
        agentId: "agent",
      },
    ],
  };
  const local = {
    ...emptyDotsData(),
    dots: [bot("local")],
    tasks: { local: "Unsent device draft" },
  };
  const f = await fixture(host(document), local);
  await f.controller.start();
  expect(f.repository.getSnapshot().data.dots).toHaveLength(2);
  expect(f.repository.getSnapshot().data).toMatchObject({
    tasks: local.tasks,
    projects: document.projects,
    chats: document.chats,
  });
  expect(f.repository.getSnapshot().data.dots[1]).toMatchObject({
    avatar: { emoji: "🎵" },
    identity: "Analyst",
  });
  expect(
    f.server
      .read()
      .document.bots.map((row) => row.id)
      .sort(),
  ).toEqual(["remote"]);
  expect(f.backup).not.toHaveBeenCalled();
  expect(JSON.stringify(f.server.read().document)).not.toContain("Unsent device draft");
  expect(f.controller.getSnapshot().migrated).toBe(true);
});

test("device bots upload automatically after the first pull, keeping a device backup and never uploading drafts", async () => {
  const f = await fixture(host(), {
    ...emptyDotsData(),
    dots: [bot("local")],
    tasks: { local: "Never upload" },
  });
  await f.controller.start();
  expect(f.backup).toHaveBeenCalledOnce();
  expect(f.server.read().document.bots).toEqual([bot("local")]);
  expect(f.server.read().document).not.toHaveProperty("tasks");
  expect(JSON.parse(f.values.get("backup")!).tasks.local).toBe("Never upload");
  expect(f.controller.getSnapshot().migrated).toBe(true);
  const second = await fixture(f.server);
  await second.controller.start();
  expect(second.repository.getSnapshot().data.dots).toEqual([bot("local")]);
  expect(second.backup).not.toHaveBeenCalled();
});

test("nothing uploads before the first pull succeeds, and an upload is retried on refresh", async () => {
  const f = await fixture(host(), { ...emptyDotsData(), dots: [bot("local")] });
  const normal = f.server.request.getMockImplementation()!;
  f.server.request.mockImplementationOnce(async () => {
    throw new Error("offline");
  });
  await f.controller.start();
  expect(f.controller.getSnapshot().phase).toBe("unavailable");
  expect(f.server.read().document.bots).toEqual([]);
  f.server.request.mockImplementation(normal);
  await f.controller.refresh();
  expect(f.server.read().document.bots).toEqual([bot("local")]);
});

test("CAS conflict replays device edits on the computer's latest Bots without asking", async () => {
  const server = host({ ...emptyHostDocument(), bots: [bot("same"), bot("other")] });
  const f = await fixture(server);
  await f.controller.start();
  f.repository.change((data) => ({
    ...data,
    dots: [bot("same", "Device edit"), bot("other")],
    tasks: { same: "Draft" },
  }));
  await f.repository.flush();
  server.change({ ...server.read().document, bots: [bot("same"), bot("other", "Other device")] });
  await f.controller.sync();
  await f.controller.sync();
  expect(f.controller.getSnapshot().phase).toBe("ready");
  expect(server.read().document.bots.map((row) => row.name)).toEqual([
    "Device edit",
    "Other device",
  ]);
  expect(f.repository.getSnapshot().data.tasks.same).toBe("Draft");
  expect(f.backup).toHaveBeenCalled();
});

test("refresh merges unrelated computer changes while retaining pending local edits", async () => {
  const server = host({ ...emptyHostDocument(), bots: [bot("one"), bot("two")] });
  const f = await fixture(server);
  await f.controller.start();
  f.repository.change((data) => ({ ...data, dots: [bot("one", "Local"), bot("two")] }));
  await f.repository.flush();
  server.change({ ...server.read().document, bots: [bot("one"), bot("two", "Remote")] });
  await f.controller.refresh();
  expect(f.repository.getSnapshot().data.dots.map((row) => row.name)).toEqual(["Local", "Remote"]);
  await f.controller.sync();
  expect(server.read().document.bots.map((row) => row.name)).toEqual(["Local", "Remote"]);
});

test("revocation or disposal fences a late read and sends no save", async () => {
  for (const close of [false, true]) {
    const server = host({ ...emptyHostDocument(), bots: [bot("private")] });
    let finish!: (result: BotsResult) => void;
    server.request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const f = await fixture(server);
    const pending = f.controller.start();
    await vi.waitFor(() => expect(finish).toBeDefined());
    if (close) f.controller.close();
    else f.revoke();
    finish(server.read());
    await pending;
    expect(f.repository.getSnapshot().data.dots).toEqual([]);
    await f.controller.sync();
    expect(server.request).toHaveBeenCalledTimes(1);
  }
});

test("a lost upload acknowledgement keeps the device copy and inspects without blindly replaying", async () => {
  const f = await fixture(host(), { ...emptyDotsData(), dots: [bot("local")] });
  const normal = f.server.request.getMockImplementation()!;
  let saves = 0;
  f.server.request.mockImplementation(async (input) => {
    const result = await normal(input);
    if (input.action === "save" && saves++ === 0) throw new Error("lost reply");
    return result;
  });
  await f.controller.start();
  expect(f.controller.getSnapshot()).toMatchObject({ phase: "unavailable", migrated: false });
  expect(f.repository.getSnapshot().data.dots).toEqual([bot("local")]);
  expect(f.cache()?.migrated).toBe(false);
  await f.controller.refresh();
  await f.controller.sync();
  expect(f.server.request.mock.calls.filter(([input]) => input.action === "save")).toHaveLength(1);
  expect(f.controller.getSnapshot().migrated).toBe(true);
});

test("new records and deletion sync after attachment, leaving device-only bots on the device", async () => {
  const f = await fixture(host({ ...emptyHostDocument(), bots: [bot("remote")] }), {
    ...emptyDotsData(),
    dots: [bot("private-local")],
  });
  await f.controller.start();
  f.repository.change((data) => ({
    ...data,
    dots: [...data.dots.filter((row) => row.id !== "remote"), bot("new")],
  }));
  await f.repository.flush();
  await f.controller.sync();
  expect(
    f.server
      .read()
      .document.bots.map((row) => row.id)
      .sort(),
  ).toEqual(["new"]);
  expect(deviceDocument(f.repository.getSnapshot().data).bots.map((row) => row.id)).toEqual([
    "private-local",
    "new",
  ]);
});

test("keeps listening: Bots added or deleted on the computer after linking reach this device", async () => {
  const f = await fixture(host({ ...emptyHostDocument(), bots: [bot("one"), bot("two")] }));
  await f.controller.start();
  expect(f.repository.getSnapshot().data.dots.map((row) => row.id)).toEqual(["one", "two"]);

  f.server.change({ ...emptyHostDocument(), bots: [bot("one"), bot("three")] });
  await vi.advanceTimersByTimeAsync(16_000);
  expect(
    f.repository
      .getSnapshot()
      .data.dots.map((row) => row.id)
      .sort(),
  ).toEqual(["one", "three"]);
  expect(f.controller.getSnapshot().phase).toBe("ready");
});

test("a deletion made on this device reaches the computer and is not brought back by a later poll", async () => {
  const f = await fixture(host({ ...emptyHostDocument(), bots: [bot("one"), bot("two")] }));
  await f.controller.start();
  f.repository.change((data) => ({ ...data, dots: data.dots.filter((row) => row.id !== "two") }));
  await vi.advanceTimersByTimeAsync(1_000);
  expect(f.server.read().document.bots.map((row) => row.id)).toEqual(["one"]);
  await vi.advanceTimersByTimeAsync(31_000);
  expect(f.repository.getSnapshot().data.dots.map((row) => row.id)).toEqual(["one"]);
});

test("a stale device copy never brings back Bots that were removed from the computer", async () => {
  const kept = bot("kept");
  const f = await fixture(host({ ...emptyHostDocument(), bots: [kept] }), {
    ...emptyDotsData(),
    // This device still has Bots that were removed from the computer before it first synced.
    dots: [kept, bot("removed-1"), bot("removed-2")],
  });
  await f.controller.start();
  await f.controller.refresh();
  await f.controller.sync();
  expect(f.server.read().document.bots).toEqual([kept]);
  expect(f.server.request.mock.calls.filter(([input]) => input.action === "save")).toHaveLength(0);
  expect(f.controller.getSnapshot().migrated).toBe(true);
  // They stay available on this device only.
  expect(f.repository.getSnapshot().data.dots.map((row) => row.id)).toEqual([
    "kept",
    "removed-1",
    "removed-2",
  ]);
});

test("an explicit removal asks the computer and reports the schedules it deleted", async () => {
  const f = await fixture(host({ ...emptyHostDocument(), bots: [bot("remote")] }));
  await f.controller.start();
  await expect(f.controller.removeBot("remote")).resolves.toEqual({
    removed: true,
    deletedSchedules: 1,
  });
  expect(f.server.read().document.bots).toEqual([]);
  expect(f.cache()?.document.bots).toEqual([]);
});

test("an absent row is a leftover copy and deletes no schedules", async () => {
  const f = await fixture(host(emptyHostDocument()));
  await f.controller.start();
  await expect(f.controller.removeBot("remote")).resolves.toEqual({
    removed: false,
    deletedSchedules: 0,
  });
  expect(f.server.request.mock.calls.filter(([input]) => input.action === "remove")).toHaveLength(
    1,
  );
});

test("a reset keeps the Bot and drops only its conversation links on this device", async () => {
  const link = (draftId: string, dotId: string) => ({
    draftId,
    dotId,
    pageId: null,
    title: draftId,
    createdAt: 1,
    serverId: "host",
    workspaceId: null,
    agentId: `agent-${draftId}`,
  });
  const f = await fixture(
    host({
      ...emptyHostDocument(),
      bots: [bot("a"), bot("b")],
      chats: [link("a1", "a"), link("b1", "b")],
    }),
  );
  await f.controller.start();
  await expect(f.controller.resetPlan("a")).resolves.toEqual(resetCounts);
  await expect(f.controller.resetBot("a")).resolves.toContain("reset");
  const data = f.repository.getSnapshot().data;
  expect(data.dots.map((row) => row.id)).toEqual(["a", "b"]);
  expect(data.chats.map((row) => row.draftId)).toEqual(["b1"]);
  // The links are not sent back up afterwards.
  await vi.advanceTimersByTimeAsync(2000);
  expect(f.server.read().document.chats.map((row) => row.draftId)).toEqual(["b1"]);
});

const project = (id: string, name = id) => ({ id, name, spaceId: null, dotIds: [] });
const projects = (...ids: string[]) => ({
  ...emptyHostDocument(),
  projects: ids.map((id) => project(id)),
});
const order = (rows: readonly { id: string }[] | undefined) => (rows ?? []).map((row) => row.id);
const moveFirst = (data: DotsData, id: string): DotsData => ({
  ...data,
  projects: [
    ...(data.projects ?? []).filter((row) => row.id === id),
    ...(data.projects ?? []).filter((row) => row.id !== id),
  ],
});

test("a moved project reaches the computer and every other device, in the same order", async () => {
  const server = host(projects("a", "b", "c"));
  const first = await fixture(server);
  const second = await fixture(server);
  await first.controller.start();
  await second.controller.start();

  first.repository.change((data) => moveFirst(data, "c"));
  await first.repository.flush();
  await first.controller.sync();
  expect(order(server.read().document.projects)).toEqual(["c", "a", "b"]);

  await second.controller.refresh();
  expect(order(second.repository.getSnapshot().data.projects)).toEqual(["c", "a", "b"]);
  await second.repository.flush();
  const generation = server.read().generation;
  await second.controller.sync();
  // Following the computer's order is not an edit: nothing goes back up.
  expect(server.read().generation).toBe(generation);
});

test("a device that moved nothing never puts the old order back", async () => {
  const server = host(projects("a", "b"));
  const f = await fixture(server);
  await f.controller.start();
  server.change(projects("b", "a"));
  f.repository.change((data) => ({
    ...data,
    projects: [project("a", "Renamed here"), project("b")],
  }));
  await f.repository.flush();
  await f.controller.sync();
  await f.controller.sync();
  expect(order(server.read().document.projects)).toEqual(["b", "a"]);
  expect(order(f.repository.getSnapshot().data.projects)).toEqual(["b", "a"]);
  expect(server.read().document.projects.find((row) => row.id === "a")?.name).toBe("Renamed here");
});

test("a move survives an unrelated change made on the computer at the same time", async () => {
  const server = host(projects("a", "b"));
  const f = await fixture(server);
  await f.controller.start();
  f.repository.change((data) => moveFirst(data, "b"));
  await f.repository.flush();
  server.change({
    ...projects("a", "b"),
    projects: [project("a", "Renamed there"), project("b")],
  });
  await f.controller.sync();
  await f.controller.sync();
  expect(order(server.read().document.projects)).toEqual(["b", "a"]);
  expect(server.read().document.projects.map((row) => row.name)).toEqual(["b", "Renamed there"]);
});

/** One device and its computer across restarts: the stored Bots and sync record survive. */
async function restartable() {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const server = host({ ...emptyHostDocument(), bots: [bot("already-there")] });
  const values = new Map([[DOTS_STORAGE_KEY, JSON.stringify(emptyDotsData())]]);
  let cache: HostSyncCache | null = null;
  const storage = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
  const device = async () => {
    const repository = createDotsRepository(storage);
    await repository.load();
    return repository;
  };
  const link = async (repository: Awaited<ReturnType<typeof device>>) => {
    const controller = createHostSyncController({
      repository,
      serverId: "host",
      owns: () => true,
      current: () => true,
      request: server.request,
      load: async () => structuredClone(cache),
      save: async (value) => {
        cache = structuredClone(value);
      },
      backup: async () => {},
    });
    await controller.start();
    return controller;
  };
  const add = async (repository: Awaited<ReturnType<typeof device>>, id: string) => {
    repository.change((data) => ({ ...data, dots: [...data.dots, bot(id)] }));
    await repository.flush();
  };
  const onComputer = () => server.read().document.bots.map((row) => row.id);
  return { server, device, link, add, onComputer };
}

test("a Bot made just before a restart is still sent", async () => {
  const f = await restartable();
  const repository = await f.device();
  const first = await f.link(repository);
  await f.add(repository, "new-one");
  first.close();
  const second = await f.link(await f.device());
  await vi.advanceTimersByTimeAsync(2_000);
  expect(f.onComputer()).toEqual(["already-there", "new-one"]);
  second.close();
});

test("a Bot made while no sync was running is sent at the next link", async () => {
  const f = await restartable();
  (await f.link(await f.device())).close();
  await f.add(await f.device(), "made-offline");
  const next = await f.link(await f.device());
  await vi.advanceTimersByTimeAsync(2_000);
  expect(f.onComputer()).toEqual(["already-there", "made-offline"]);
  next.close();
});

test("a Bot removed on the computer while no sync was running stays removed", async () => {
  const f = await restartable();
  (await f.link(await f.device())).close();
  f.server.change(emptyHostDocument());
  const next = await f.link(await f.device());
  await vi.advanceTimersByTimeAsync(2_000);
  expect(f.onComputer()).toEqual([]);
  next.close();
});

/** A computer that keeps a Space added to a Bot waiting for the Owner. */
function holdingHost() {
  const space = { id: "notes", name: "Notes", description: "" };
  const start = { ...emptyHostDocument(), bots: [bot("scout")], spaces: [space] };
  const server = host(start);
  const inner = server.request.getMockImplementation()!;
  server.request.mockImplementation(async (input) => {
    if (input.action !== "save") return inner(input);
    return inner({
      ...input,
      document: {
        ...input.document,
        bots: input.document.bots.map((row) => ({
          ...row,
          spaceId: null,
          authorizedSpaceIds: [],
        })),
      },
    });
  });
  return server;
}

test("a Space the computer keeps waiting is dropped here and not sent again", async () => {
  const f = await fixture(holdingHost());
  await f.controller.start();
  const saves = () => f.server.request.mock.calls.filter(([input]) => input.action === "save");
  f.repository.change((data) => ({
    ...data,
    dots: data.dots.map((dot) => ({ ...dot, spaceId: "notes", authorizedSpaceIds: ["notes"] })),
  }));
  await vi.advanceTimersByTimeAsync(5_000);
  expect(saves()).toHaveLength(1);
  expect(f.repository.getSnapshot().data.dots[0]).toMatchObject({
    spaceId: null,
    authorizedSpaceIds: [],
  });
  expect(f.controller.getSnapshot().phase).toBe("ready");

  // The Owner approves on the computer: the next read brings the Space.
  const approved = f.server.read().document;
  f.server.change({
    ...approved,
    bots: [{ ...approved.bots[0]!, authorizedSpaceIds: ["notes"] }],
  });
  await f.controller.refresh();
  expect(f.repository.getSnapshot().data.dots[0]?.authorizedSpaceIds).toEqual(["notes"]);
});
