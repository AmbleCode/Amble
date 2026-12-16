import { expect, test, vi } from "vitest";
import type { BotDocument } from "@getpaseo/protocol/bots";
import { BotsService, rejectBotsFrame, type BotsState } from "./index.js";
import { createBotsSessionHandler, botsSessionFeatureFlags } from "../session/index.js";

function document(name = "Researcher"): BotDocument {
  return {
    version: 1,
    bots: [
      {
        id: "bot",
        name,
        instructions: "Retain these instructions.",
        spaceId: "space",
        authorizedSpaceIds: ["space"],
        composerDraftId: "composer",
        identity: "research specialist",
        avatar: { emoji: "R" },
        modelBinding: { serverId: "host", provider: "claude", model: "model" },
      },
    ],
    spaces: [
      {
        id: "space",
        name: "Research",
        description: "Notes",
        hostBinding: { serverId: "host", spaceId: "host-space" },
      },
    ],
    projects: [{ id: "project", name: "Project", spaceId: "space", dotIds: ["bot"] }],
    chats: [
      {
        draftId: "draft",
        dotId: "bot",
        pageId: "local-page",
        title: "Research conversation",
        createdAt: 1,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "exact-agent",
      },
    ],
  };
}
function fixture() {
  let state: BotsState | null = null;
  let current = true;
  const load = vi.fn(async () => structuredClone(state));
  const save = vi.fn(async (next: BotsState, assertCurrent: () => void) => {
    assertCurrent();
    state = structuredClone(next);
  });
  const service = new BotsService({ load, save });
  const access = { actor: "owner", current: () => current };
  return {
    service,
    access,
    load,
    save,
    revoke: () => {
      current = false;
    },
  };
}

function removalFixture(deleteForDot: (dotId: string) => Promise<{ deleted: number }>) {
  const state: BotsState = { generation: 1, document: document() };
  const saves: BotsState[] = [];
  const service = new BotsService(
    {
      load: async () => structuredClone(state),
      save: async (next) => void saves.push(structuredClone(next)),
    },
    { deleteForDot },
  );
  return { service, access: { actor: "owner", current: () => true }, saves };
}

test("retitling a Bot chat changes only its provisional title", async () => {
  const f = fixture();
  await f.service.execute(f.access, {
    action: "save",
    expectedGeneration: 0,
    document: document(),
  });
  expect(
    await f.service.retitleChatForAgent(f.access, {
      agentId: "exact-agent",
      previousTitle: "Research conversation",
      title: "Generated title",
    }),
  ).toBe("updated");
  expect(await f.service.execute(f.access, { action: "get" })).toMatchObject({
    document: { chats: [{ title: "Generated title" }] },
  });
  expect(
    await f.service.retitleChatForAgent(f.access, {
      agentId: "exact-agent",
      previousTitle: "Research conversation",
      title: "Overwrite attempt",
    }),
  ).toBe("user-set");
  expect(
    await f.service.retitleChatForAgent(f.access, {
      agentId: "missing-agent",
      previousTitle: "x",
      title: "Anything",
    }),
  ).toBe("missing");
  expect(
    await f.service.retitleChatForAgent(null, {
      agentId: "exact-agent",
      previousTitle: "Generated title",
      title: "No access",
    }),
  ).rejects.toThrow("BOTS_DENIED");
});

test("remove deletes the Bot's schedules before saving the document without it", async () => {
  const deleteForDot = vi.fn(async () => ({ deleted: 3 }));
  const f = removalFixture(deleteForDot);
  const result = await f.service.execute(f.access, {
    action: "remove",
    expectedGeneration: 1,
    botId: "bot",
  });
  expect(result).toMatchObject({ type: "removed", generation: 2, deletedSchedules: 3 });
  if (result.type !== "removed") throw new Error("expected removed");
  expect(result.document.bots).toEqual([]);
  expect(result.document.chats).toEqual([]);
  expect(result.document.projects[0]!.dotIds).toEqual([]);
  expect(deleteForDot).toHaveBeenCalledWith("bot");
  expect(f.saves).toHaveLength(1);
});

test("remove of a row that is not synced deletes nothing and reports not synced", async () => {
  const deleteForDot = vi.fn(async () => ({ deleted: 1 }));
  const f = removalFixture(deleteForDot);
  await expect(
    f.service.execute(f.access, { action: "remove", expectedGeneration: 1, botId: "absent" }),
  ).rejects.toThrow("BOTS_NOT_SYNCED");
  expect(deleteForDot).not.toHaveBeenCalled();
  expect(f.saves).toHaveLength(0);
});

test("remove keeps the row and saves nothing when a schedule cannot be deleted", async () => {
  const f = removalFixture(async () => {
    throw new Error("schedule store unavailable");
  });
  await expect(
    f.service.execute(f.access, { action: "remove", expectedGeneration: 1, botId: "bot" }),
  ).rejects.toThrow("BOTS_REMOVAL_FAILED");
  expect(f.saves).toHaveLength(0);
});

test("remove is generation-bound", async () => {
  const deleteForDot = vi.fn(async () => ({ deleted: 0 }));
  const f = removalFixture(deleteForDot);
  await expect(
    f.service.execute(f.access, { action: "remove", expectedGeneration: 0, botId: "bot" }),
  ).resolves.toEqual({ type: "conflict", generation: 1 });
  expect(deleteForDot).not.toHaveBeenCalled();
});

test("two devices read one host definition and CAS rejects stale edits and deletes", async () => {
  const f = fixture();
  expect(await f.service.execute(f.access, { action: "get" })).toMatchObject({ generation: 0 });
  const imported = document();
  expect(
    await f.service.execute(f.access, {
      action: "save",
      expectedGeneration: 0,
      document: imported,
    }),
  ).toEqual({ type: "document", generation: 1, document: imported });
  expect(await f.service.execute(f.access, { action: "list" })).toEqual({
    type: "document",
    generation: 1,
    document: imported,
  });
  const results = await Promise.all([
    f.service.execute(f.access, {
      action: "save",
      expectedGeneration: 1,
      document: document("Device A"),
    }),
    f.service.execute(f.access, {
      action: "save",
      expectedGeneration: 1,
      document: document("Device B"),
    }),
  ]);
  expect(results[0]).toMatchObject({ type: "document", generation: 2 });
  expect(results[1]).toEqual({ type: "conflict", generation: 2 });
  expect(
    await f.service.execute(f.access, {
      action: "save",
      expectedGeneration: 1,
      document: { version: 1, bots: [], spaces: [], projects: [], chats: [] },
    }),
  ).toEqual({ type: "conflict", generation: 2 });
  expect(await f.service.execute(f.access, { action: "get" })).toMatchObject({
    document: { bots: [{ name: "Device A" }], chats: [{ agentId: "exact-agent" }] },
  });
  expect(f.save).toHaveBeenCalledTimes(2);
  expect(imported).toEqual(document());
});

test.each([
  null,
  { actor: "developer", current: () => true },
  { actor: "viewer", current: () => true },
  { actor: "owner", current: () => false },
])("denied callers cannot parse, read or write host data: %j", async (access) => {
  const f = fixture();
  const payload = {
    get action() {
      throw new Error("payload must not be touched");
    },
  };
  await expect(f.service.execute(access, payload)).rejects.toThrow("BOTS_DENIED");
  expect(f.load).not.toHaveBeenCalled();
  expect(f.save).not.toHaveBeenCalled();
});

test("revocation during an asynchronous read prevents mutation and egress", async () => {
  const f = fixture();
  f.load.mockImplementationOnce(async () => {
    f.revoke();
    return null;
  });
  await expect(
    f.service.execute(f.access, { action: "save", expectedGeneration: 0, document: document() }),
  ).rejects.toThrow("BOTS_DENIED");
  expect(f.save).not.toHaveBeenCalled();
});

test("invalid references, private fields, bounds and corrupt storage never replace host state", async () => {
  const f = fixture();
  const bad = document();
  bad.projects[0].dotIds = ["missing"];
  await expect(
    f.service.execute(f.access, { action: "save", expectedGeneration: 0, document: bad }),
  ).rejects.toThrow("BOTS_INVALID");
  await expect(
    f.service.execute(f.access, {
      action: "save",
      expectedGeneration: 0,
      document: { ...document(), apiKey: "must not escape" },
    }),
  ).rejects.toThrow("BOTS_INVALID");
  await expect(
    f.service.execute(f.access, { action: "get", extra: "x".repeat(4 * 1024 * 1024) }),
  ).rejects.toThrow("BOTS_LIMIT");
  f.load.mockResolvedValueOnce({
    generation: 4,
    document: { ...document(), secret: "hidden" },
  } as unknown as BotsState);
  await expect(f.service.execute(f.access, { action: "get" })).rejects.toThrow("BOTS_UNAVAILABLE");
  expect(f.save).not.toHaveBeenCalled();
});

test("raw-frame admission authenticates before payload parsing and redacts errors", () => {
  const emit = vi.fn();
  expect(
    rejectBotsFrame(
      {
        type: "session",
        message: {
          type: "bot.bots.request",
          requestId: "denied",
          get request() {
            throw new Error("private payload");
          },
        },
      } as unknown as Parameters<typeof rejectBotsFrame>[0],
      { ownerAllowed: () => false, emit },
    ),
  ).toBe(true);
  expect(emit).toHaveBeenCalledWith({
    type: "rpc_error",
    payload: {
      requestId: "denied",
      requestType: "bot.bots.request",
      code: "BOTS_DENIED",
      error: "BOTS_DENIED",
    },
  });
  emit.mockClear();
  expect(
    rejectBotsFrame(
      {
        type: "session",
        message: {
          type: "bot.bots.request",
          requestId: "invalid",
          request: { secret: "must not appear" },
        },
      } as unknown as Parameters<typeof rejectBotsFrame>[0],
      { ownerAllowed: () => true, emit },
    ),
  ).toBe(true);
  expect(JSON.stringify(emit.mock.calls)).not.toContain("must not appear");
  expect(emit.mock.calls[0][0].payload.code).toBe("BOTS_INVALID");
});

test("session advertises only current Owner capability and drops a revoked reply", async () => {
  const f = fixture();
  const emit = vi.fn();
  let owner = true;
  const handler = createBotsSessionHandler({
    services: { bots: f.service },
    ownerAllowed: () => owner,
    callerId: () => "device",
    signal: () => new AbortController().signal,
    authorizeAgent: vi.fn(),
    emit,
  });
  expect(
    botsSessionFeatureFlags({ allowsBotPages: () => false, allowsBotCapability: handler.allows })
      .botSync,
  ).toBe(true);
  f.load.mockImplementationOnce(async () => {
    owner = false;
    return null;
  });
  await handler.dispatch({
    type: "bot.bots.request",
    requestId: "read",
    request: { action: "get" },
  });
  expect(emit).not.toHaveBeenCalled();
  expect(handler.allows("bots")).toBe(false);
  await expect(
    handler.dispatch({
      type: "bot.bots.request",
      requestId: "forged",
      request: { action: "get" },
    }),
  ).rejects.toThrow("BOTS_DENIED");
});

test("after a durable save, the hook sees the previous and new documents; a hook failure never fails the save", async () => {
  let state: BotsState | null = { generation: 1, document: document() };
  const seen: Array<[number, number]> = [];
  const service = new BotsService(
    {
      load: async () => structuredClone(state),
      save: async (next) => {
        state = structuredClone(next);
      },
    },
    undefined,
    async (previous, next) => {
      seen.push([previous.generation, next.generation]);
      throw new Error("BOT_PAGES_UNAVAILABLE");
    },
  );
  const access = { actor: "owner", current: () => true };
  const saved = await service.execute(access, {
    action: "save",
    expectedGeneration: 1,
    document: document("Renamed"),
  });
  expect(saved.type).toBe("document");
  expect(seen).toEqual([[1, 2]]);
  // A conflict and a refused caller save nothing, so nothing follows them.
  await service.execute(access, { action: "save", expectedGeneration: 1, document: document() });
  await expect(
    service.execute({ actor: "viewer", current: () => true }, { action: "get" }),
  ).rejects.toThrow("BOTS_DENIED");
  expect(seen).toEqual([[1, 2]]);
});
