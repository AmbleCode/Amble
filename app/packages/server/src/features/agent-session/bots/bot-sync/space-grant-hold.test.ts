import { expect, test, vi } from "vitest";
import type { BotDocument, BotsResult } from "@getpaseo/protocol/bots";
import type { BotOwnerApprovalsResult } from "@getpaseo/protocol/bot-owner-approvals";
import type { SessionInboundMessage } from "@getpaseo/protocol/messages";
import { createGrantSpaceApplier, spaceGrantStamp } from "../agent-tools/space-grant.js";
import type { BotAssignmentStore } from "../agent-tools/management.js";
import { createBotsOwnerApprovalsRpc, OwnerApprovalService } from "../owner-approvals/index.js";
import { createBotsSessionHandler, type BotsSessionServices } from "../session/index.js";
import { createSpaceGrantHold } from "./space-grant-hold.js";
import { BotsService, type BotsState } from "./service.js";

type Bot = BotDocument["bots"][number];
const bot = (id: string, spaces: string[] = [], spaceId: string | null = null): Bot => ({
  id,
  name: id,
  instructions: "Work",
  spaceId,
  authorizedSpaceIds: spaces,
});
const space = (id: string, target?: string) => ({
  id,
  name: id,
  description: "",
  ...(target ? { hostBinding: { serverId: "host", spaceId: target } } : {}),
});
const doc = (bots: Bot[], spaces = [space("notes"), space("plans")]): BotDocument => ({
  version: 1,
  bots,
  spaces,
  projects: [],
  chats: [],
});

function fixture(initial: BotDocument = doc([bot("scout")])) {
  let state: BotsState = { generation: 1, document: initial };
  const writes = vi.fn();
  const service = new BotsService({
    load: async () => structuredClone(state),
    save: async (next) => {
      writes();
      state = structuredClone(next);
    },
  });
  const owner = { actor: "owner", current: () => true };
  const store: BotAssignmentStore = {
    read: async () => structuredClone(state),
    write: async (expectedGeneration, document) => {
      const result = await service.execute(owner, {
        action: "save",
        expectedGeneration,
        document,
      });
      if (result.type !== "document" && result.type !== "conflict") throw new Error("unexpected");
      return result.type === "conflict"
        ? result
        : { type: "saved", generation: result.generation, document: result.document };
    },
  };
  const approvals = new OwnerApprovalService({
    appliers: {
      resume_runtime: { currentStamp: async () => "", apply: async () => {} },
      grant_computer: { currentStamp: async () => "", apply: async () => {} },
      grant_space: createGrantSpaceApplier(store),
    },
  });
  const diagnose = vi.fn();
  const clients = createSpaceGrantHold(service, { approvals, diagnose });
  const save = (document: BotDocument, holds = true, expectedGeneration = state.generation) =>
    clients.execute(
      { ...owner, ...(holds ? { holdsSpaceGrants: true } : {}) },
      { action: "save", expectedGeneration, document },
    );
  return {
    service,
    clients,
    approvals,
    store,
    writes,
    diagnose,
    save,
    state: () => state,
    bot: (id = "scout") => state.document.bots.find((row) => row.id === id),
    pending: () => approvals.listPending(),
    async approveAll() {
      for (const row of await approvals.listPending()) await approvals.decide(row.id, "approve");
    },
  };
}
const served = (result: BotsResult) => {
  if (result.type !== "document") throw new Error(`expected document, got ${result.type}`);
  return result.document;
};

test("a save cannot add a Space: it is held and raised for the Owner", async () => {
  const f = fixture();
  const result = await f.save(doc([bot("scout", ["notes"], "notes")]));
  expect(served(result).bots[0]).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
  expect(f.bot()).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
  const [row] = await f.pending();
  expect(row).toMatchObject({
    kind: "grant_space",
    targetBotId: "scout",
    preparedBy: "owner",
    summary: "Let scout use notes",
  });
});

test("removing a Space applies at once, also beside an addition", async () => {
  const f = fixture(doc([bot("scout", ["notes"], "notes")]));
  await f.save(doc([bot("scout", [], null)]));
  expect(f.bot()).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
  expect(await f.pending()).toEqual([]);

  const g = fixture(doc([bot("scout", ["notes"], "notes")]));
  await g.save(doc([bot("scout", ["plans"], "plans")]));
  expect(g.bot()).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
  expect(await g.pending()).toHaveLength(1);
});

test("the Owner's approval adds each held Space, and the default it was chosen as", async () => {
  const f = fixture();
  await f.save(doc([bot("scout", ["notes", "plans"], "plans")]));
  expect(await f.pending()).toHaveLength(2);
  // One approval does not expire the other.
  await f.approveAll();
  expect(f.bot()).toMatchObject({ spaceId: "plans", authorizedSpaceIds: ["notes", "plans"] });
});

test("a new Bot starts with no Space, also after removal and re-adding in two saves", async () => {
  const f = fixture(doc([bot("scout", ["notes"])]));
  await f.save(doc([]));
  await f.save(doc([bot("scout", ["notes"])]));
  expect(f.bot()).toMatchObject({ authorizedSpaceIds: [] });
  expect(await f.pending()).toHaveLength(1);
  await f.save(doc([bot("scout"), bot("new", ["plans"], "plans")]));
  expect(f.bot("new")).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
});

test("a default Space outside the list is refused, and a legacy default change is held", async () => {
  const f = fixture();
  await expect(f.save(doc([bot("scout", [], "notes")]))).rejects.toThrow("BOTS_INVALID");
  expect(f.writes).not.toHaveBeenCalled();

  const legacy = (spaceId: string): Bot => ({
    id: "scout",
    name: "scout",
    instructions: "Work",
    spaceId,
  });
  const g = fixture(doc([legacy("notes")]));
  await g.save(doc([legacy("plans")]));
  expect(g.bot()).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
  expect(await g.pending()).toHaveLength(1);
});

test("a saved Space keeps its Space on the computer, held by a Bot or not", async () => {
  const f = fixture(doc([bot("scout", ["notes"])], [space("notes", "notes")]));
  await f.save(doc([bot("scout", ["notes"])], [space("notes", "secret")]));
  expect(f.state().document.spaces[0]?.hostBinding?.spaceId).toBe("notes");
  // Held by nobody for one save, then re-pointed.
  await f.save(doc([bot("scout")], [space("notes", "notes")]));
  await f.save(doc([bot("scout")], [space("notes", "secret")]));
  expect(f.state().document.spaces[0]?.hostBinding?.spaceId).toBe("notes");
  // Removed and added again in one save is the same row.
  await f.save(doc([bot("scout", ["notes"])], [space("notes", "secret")]));
  expect(f.state().document.spaces[0]?.hostBinding?.spaceId).toBe("notes");
  expect(f.bot()).toMatchObject({ authorizedSpaceIds: [] });
});

test("a Space deleted and re-created elsewhere expires what was waiting for it", async () => {
  const f = fixture(doc([bot("scout")], [space("notes", "notes")]));
  await f.save(doc([bot("scout", ["notes"])], [space("notes", "notes")]));
  const [settings] = await f.pending();
  const agent = await f.approvals.prepare({
    kind: "grant_space",
    targetBotId: "agent",
    preparedBy: "agent",
    summary: "Let agent use notes",
    stamp: spaceGrantStamp(f.state().document, "scout", ["notes"]),
    payload: { dotId: "scout", authorizeSpaceIds: ["notes"] },
  });
  await f.save(doc([bot("scout")], []));
  await f.save(doc([bot("scout")], [space("notes", "secret")]));
  for (const row of [settings!, agent])
    await expect(f.approvals.decide(row.id, "approve")).rejects.toThrow("OWNER_APPROVAL_STALE");
  expect(f.bot()).toMatchObject({ authorizedSpaceIds: [] });

  // Asking again names the Space on the computer it now stands for.
  await f.save(doc([bot("scout", ["notes"])], [space("notes", "secret")]));
  expect((await f.pending())[0]?.summary).toBe("Let scout use notes (secret on the computer)");
});

test("an older client is answered with its own document, and does not write again", async () => {
  const f = fixture();
  const sent = doc([bot("scout", ["notes"], "notes")]);
  const first = await f.save(sent, false);
  expect(served(first)).toEqual(sent);
  expect(f.bot()).toMatchObject({ authorizedSpaceIds: [] });
  const writes = f.writes.mock.calls.length;
  const again = await f.save(sent, false);
  expect(again).toMatchObject({ type: "document", generation: f.state().generation });
  expect(f.writes.mock.calls.length).toBe(writes);
  expect(await f.pending()).toHaveLength(1);
});

test("declining writes a new revision, so a client that kept the Space reads it away", async () => {
  const f = fixture();
  await f.save(doc([bot("scout", ["notes"])]), false);
  const before = f.state().generation;
  await f.approvals.decide((await f.pending())[0]!.id, "decline");
  expect(f.state().generation).toBe(before + 1);
  expect(f.bot()).toMatchObject({ authorizedSpaceIds: [] });
});

test("when no request can be raised, no client is told the Space was saved", async () => {
  const f = fixture();
  vi.spyOn(f.approvals, "prepare").mockRejectedValue(new Error("OWNER_APPROVAL_LIMIT"));
  const result = await f.save(doc([bot("scout", ["notes"])]), false);
  expect(served(result).bots[0]).toMatchObject({ authorizedSpaceIds: [] });
  expect(f.diagnose).toHaveBeenCalledWith({ botId: "scout", spaceId: "notes" });
});

test("a stale or refused save raises nothing", async () => {
  const f = fixture();
  const wide = doc([bot("scout", ["notes"])]);
  await expect(f.save(wide, true, 0)).resolves.toEqual({ type: "conflict", generation: 1 });
  await expect(
    f.clients.execute(
      { actor: "viewer", current: () => true },
      { action: "save", expectedGeneration: 1, document: wide },
    ),
  ).rejects.toThrow("BOTS_DENIED");
  expect(await f.pending()).toEqual([]);
  expect(f.writes).not.toHaveBeenCalled();
});

test("over a session: capable clients see the request, and only the Owner approves it", async () => {
  const f = fixture();
  let ownerAllowed = true;
  const emit = vi.fn();
  const session = (capable: boolean) =>
    createBotsSessionHandler({
      services: {
        bots: f.clients,
        ownerApprovals: createBotsOwnerApprovalsRpc(f.approvals),
      } as unknown as BotsSessionServices,
      ownerAllowed: () => ownerAllowed,
      supports: (feature) => capable && feature === "botSpaceGrantHold",
      callerId: () => "owner-device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
  const send = async (capable: boolean, type: string, request: unknown) => {
    emit.mockClear();
    await session(capable).dispatch({ type, requestId: "r", request } as SessionInboundMessage);
    return emit.mock.calls[0]![0].payload.result;
  };
  const wide = doc([bot("scout", ["notes"])]);
  const answer: BotsResult = await send(true, "bot.bots.request", {
    action: "save",
    expectedGeneration: 1,
    document: wide,
  });
  expect(served(answer).bots[0]).toMatchObject({ authorizedSpaceIds: [] });

  const list = (capable: boolean): Promise<BotOwnerApprovalsResult> =>
    send(capable, "bot.owner-approvals.request", { action: "list" });
  expect((await list(false)).approvals[0]).not.toHaveProperty("spaceGrant");
  const [row] = (await list(true)).approvals;
  expect(row?.spaceGrant).toEqual({ botId: "scout", spaceIds: ["notes"], fromSettings: true });

  ownerAllowed = false;
  await expect(
    send(true, "bot.owner-approvals.request", {
      action: "decide",
      approvalId: row!.id,
      decision: "approve",
    }),
  ).rejects.toThrow("BOT_OWNER_APPROVAL_DENIED");
  expect(f.bot()).toMatchObject({ authorizedSpaceIds: [] });

  ownerAllowed = true;
  await send(true, "bot.owner-approvals.request", {
    action: "decide",
    approvalId: row!.id,
    decision: "approve",
  });
  expect(f.bot()).toMatchObject({ authorizedSpaceIds: ["notes"] });
});
