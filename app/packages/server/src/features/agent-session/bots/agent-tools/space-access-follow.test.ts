import { expect, test, vi } from "vitest";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import type { AgentSubscriber } from "../../../../server/agent/agent-manager.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import {
  BotsPagesService,
  registerBotsPageToolsInScope,
  type BotsPagesAccess,
  type BotsPagesPersistence,
} from "../pages/index.js";
import { createBotsPagesHost, type BotsAgentScope } from "../pages-host/index.js";
import { createPageBindingSync } from "./page-binding-sync.js";
import { createSpaceAccessFollow, watchTurnEnds } from "./space-access-follow.js";

/**
 * The owner's 2026-11-28 report: seven Bots assigned to the Marketing Team Space in Bots settings,
 * yet each Bot's existing conversation saw `list_authorized_spaces` = [] and SONG_PAGES_DENIED.
 */
const JETT = "agent-jett";
const JETT_SECOND = "agent-jett-second";
const COORDINATOR = "agent-coordinator";
/** A second conversation for the coordinator Bot; only tests that add its chat row use it. */
const COORDINATOR_SECOND = "agent-coordinator-second";
const WRITER = "agent-writer";
const STRANGER = "agent-stranger";
/** An agent that put a Bot's label on itself; the app then imported it as a chat. */
const IMPOSTER = "agent-imposter";
const REMOTE = "agent-remote-principal";

const bot = (id: string, authorizedSpaceIds: string[]) => ({
  id,
  name: id,
  instructions: "Work",
  spaceId: authorizedSpaceIds[0] ?? null,
  authorizedSpaceIds,
});

const chat = (dotId: string, agentId: string, serverId: string) => ({
  draftId: `draft-${agentId}`,
  dotId,
  pageId: `page-${agentId}`,
  title: dotId,
  createdAt: 1,
  serverId,
  workspaceId: "workspace",
  agentId,
});

const held = (id: string, serverId = "host") => ({
  id,
  name: id,
  description: "",
  hostBinding: { serverId, spaceId: id },
});

function initialDocument(): SongBotDocument {
  return {
    version: 1,
    bots: [
      bot("dot-jett", ["space-marketing"]),
      bot("dot-coordinator", ["space-marketing"]),
      bot("dot-writer", []),
      bot("dot-remote", ["space-marketing"]),
    ],
    spaces: [
      held("space-marketing"),
      held("space-private"),
      { id: "space-unlinked", name: "Unlinked", description: "" },
      held("space-far", "other-host"),
    ],
    projects: [],
    // The coordinator is not enrolled; the person made its chat on this computer.
    chats: [
      chat("dot-coordinator", COORDINATOR, "host"),
      { ...chat("dot-jett", IMPOSTER, "host"), draftId: `host-song-${IMPOSTER}` },
      chat("dot-jett", STRANGER, "other-host"),
    ],
  };
}

async function fixture(initial: SongBotDocument = initialDocument()) {
  let document = initial;
  const agents = [JETT, JETT_SECOND, COORDINATOR, COORDINATOR_SECOND, WRITER, STRANGER, IMPOSTER];
  const scopes = new Map<string, BotsAgentScope>(
    agents.map((agentId) => [
      agentId,
      { agentId, principalId: null, workspaceId: null, active: true, foreignExecution: false },
    ]),
  );
  // Started for a non-owner principal the host does not trust with Pages.
  scopes.set(REMOTE, {
    agentId: REMOTE,
    principalId: "viewer-principal",
    workspaceId: null,
    active: true,
    foreignExecution: false,
  });
  /** This computer's runtime enrollment of Bot conversations. */
  const enrolled = new Map<string, string>([
    [JETT, "dot-jett"],
    [JETT_SECOND, "dot-jett"],
    [WRITER, "dot-writer"],
    [REMOTE, "dot-remote"],
  ]);
  const busy = new Set<string>();
  const saved = new Map<string, unknown>();
  const persistence: BotsPagesPersistence = {
    load: vi.fn(async (owner) => structuredClone(saved.get(owner) ?? null)),
    save: vi.fn(async (owner, state) => {
      saved.set(owner, structuredClone(state));
    }),
  };
  const host = createBotsPagesHost({
    directory: "unused",
    agentScope: async (agentId) => scopes.get(agentId) ?? null,
    principalIsOwner: (id) => id === "local-owner",
    workspaceCurrent: async () => true,
    readTimeline: async () => ({ epoch: "e", sequence: 0, rows: [] }),
  });
  /** Every binding change; on the real host each one cancels that conversation's run. */
  const changed: string[] = [];
  const pages = new BotsPagesService({
    persistence,
    onBindingChanged: (agentId) => {
      changed.push(agentId);
    },
  });
  const owner: BotsPagesAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: host.authorizeAgent,
  };
  const link = (spaceId: string) =>
    pages.execute(owner, { action: "link_space", spaceId, name: spaceId, description: "" });
  for (const space of initial.spaces)
    if (space.hostBinding?.serverId === "host") await link(space.id);
  const sync = createPageBindingSync({ serverId: "host", pages, access: owner });
  const diagnose = vi.fn();
  const enrollmentStore = { readable: true };
  const follow = createSpaceAccessFollow({
    serverId: "host",
    sync,
    document: async () => structuredClone(document),
    enrollments: async () => {
      if (!enrollmentStore.readable) throw new Error("SONG_RUNTIME_UNAVAILABLE");
      return [...enrolled].map(([agentId, dotId]) => ({ agentId, dotId }));
    },
    idle: async (agentId) => !busy.has(agentId),
    diagnose,
  });
  const spacesOf = async (agentId: string) => {
    const registered = new Map<string, PaseoToolDefinition>();
    registerBotsPageToolsInScope(
      { callerAgentId: agentId },
      { service: pages, resolveAccess: host.tools.resolveAccess },
      (name, c, h) => registered.set(name, { name, ...c, handler: h }),
    );
    const result = await registered.get("list_authorized_spaces")!.handler({}, {});
    if (result.isError) return (result.structuredContent as { code: string }).code;
    return (result.structuredContent as { spaces: Array<{ id: string }> }).spaces.map((s) => s.id);
  };
  const bindings = async () => {
    const result = await pages.execute(owner, { action: "list_bindings" });
    return result.type === "bindings" ? result.bindings : [];
  };
  const bound = async () => (await bindings()).map((row) => row.agentId).sort();
  const ownerSaves = async (change: (doc: SongBotDocument) => SongBotDocument) => {
    const previous = document;
    document = change(structuredClone(document));
    await follow.afterOwnerSave(previous, document);
  };
  const withAccess = (dotId: string, spaceIds: string[]) => (doc: SongBotDocument) => ({
    ...doc,
    bots: doc.bots.map((row) => (row.id === dotId ? bot(dotId, spaceIds) : row)),
  });
  /** A binding made outside the follower, as an approved `assign_bot` grant does. */
  const grantDirectly = (agentId: string, dotId: string, spaceIds: string[]) =>
    sync.grant({ agentId, dotId, document: structuredClone(document), spaceIds });
  return {
    follow,
    spacesOf,
    bindings,
    bound,
    ownerSaves,
    withAccess,
    link,
    diagnose,
    scopes,
    busy,
    changed,
    pages,
    owner,
    enrollmentStore,
    grantDirectly,
  };
}

test("an Owner's tick reaches every existing conversation of that Bot", async () => {
  const doc = initialDocument();
  doc.bots[0] = bot("dot-jett", []);
  const f = await fixture(doc);
  expect(await f.spacesOf(JETT)).toEqual([]);

  await f.ownerSaves(f.withAccess("dot-jett", ["space-marketing"]));

  expect(await f.spacesOf(JETT)).toEqual(["space-marketing"]);
  expect(await f.spacesOf(JETT_SECOND)).toEqual(["space-marketing"]);
  expect(await f.bound()).toEqual([JETT, JETT_SECOND].sort());
  expect((await f.bindings())[0]).toMatchObject({
    dotId: "dot-jett",
    spaceIds: ["space-marketing"],
    defaultSpaceId: "space-marketing",
  });
});

test("the reported state: assigned but unlinked says why, and Link Space grants it", async () => {
  const doc = initialDocument();
  doc.spaces[0] = { id: "space-marketing", name: "Marketing Team", description: "" };
  const f = await fixture(doc);

  await f.follow.followAll();
  await f.follow.followAll();
  expect(await f.spacesOf(JETT)).toEqual([]);
  expect(await f.bindings()).toEqual([]);
  // Linking is the Owner's step; this path never does it.
  const before = await f.pages.execute(f.owner, { action: "list_spaces" });
  expect(before.type === "spaces" && before.spaces.map((s) => s.id)).toEqual(["space-private"]);
  const notices = f.diagnose.mock.calls.filter(([, detail]) => detail.agentId === JETT);
  expect(notices).toEqual([
    [
      "SONG_PAGES_SPACE_NOT_LINKED",
      { agentId: JETT, dotId: "dot-jett", spaceId: "space-marketing" },
    ],
  ]);

  await f.link("space-marketing");
  await f.ownerSaves((next) => ({
    ...next,
    spaces: next.spaces.map((s) => (s.id === "space-marketing" ? held(s.id) : s)),
  }));

  expect(await f.spacesOf(JETT)).toEqual(["space-marketing"]);
  expect(await f.spacesOf(COORDINATOR)).toEqual(["space-marketing"]);
});

test("host start grants what was already assigned, to enrolled and person-made chats", async () => {
  const f = await fixture();
  await f.follow.followAll();
  expect(await f.bound()).toEqual([COORDINATOR, JETT, JETT_SECOND].sort());
  expect(await f.spacesOf(COORDINATOR)).toEqual(["space-marketing"]);
});

test("nothing new writes no binding, so no run is cancelled", async () => {
  const f = await fixture();
  await f.follow.followAll();
  f.changed.length = 0;
  await f.follow.followAll();
  await f.follow.follow(JETT);
  await f.ownerSaves((doc) => ({
    ...doc,
    bots: doc.bots.map((row) => ({ ...row, name: "Renamed" })),
  }));
  expect(f.changed).toEqual([]);
});

test("a running conversation is left alone until its turn ends", async () => {
  const f = await fixture();
  f.busy.add(JETT);
  await f.follow.followAll();
  expect(f.changed).not.toContain(JETT);
  expect(await f.spacesOf(JETT)).toEqual([]);
  expect(await f.spacesOf(JETT_SECOND)).toEqual(["space-marketing"]);

  f.busy.delete(JETT);
  await f.follow.follow(JETT);
  expect(await f.spacesOf(JETT)).toEqual(["space-marketing"]);
});

test("never widens: unassigned Bots, unrecorded chats and other Spaces stay refused", async () => {
  const f = await fixture();
  await f.follow.followAll();
  expect(await f.spacesOf(WRITER)).toEqual([]); // a Bot with no Space
  expect(await f.spacesOf(STRANGER)).toEqual([]); // its saved chat is another computer's
  // Jett is assigned Marketing only; Private (held here, granted to nobody) stays out.
  expect(await f.spacesOf(JETT)).toEqual(["space-marketing"]);
});

test("a label an agent set, or a chat imported from one, grants nothing", async () => {
  const f = await fixture();
  await f.follow.followAll();
  await f.follow.follow(IMPOSTER);
  expect(await f.spacesOf(IMPOSTER)).toEqual([]);
  expect(await f.bound()).not.toContain(IMPOSTER);
});

test("host enrollment decides the Bot, even if a saved chat says otherwise", async () => {
  const doc = initialDocument();
  doc.chats.push(chat("dot-jett", WRITER, "host"));
  const f = await fixture(doc);
  await f.follow.followAll();
  expect(await f.spacesOf(WRITER)).toEqual([]);
});

test("a Space held by another computer is not bound here", async () => {
  const f = await fixture();
  await f.ownerSaves(f.withAccess("dot-jett", ["space-far"]));
  expect(await f.spacesOf(JETT)).toEqual([]);
  expect(f.diagnose).toHaveBeenCalledWith("SONG_PAGES_SPACE_ELSEWHERE", {
    agentId: JETT,
    dotId: "dot-jett",
    spaceId: "space-far",
  });
});

test("a conversation for a non-owner principal is not bound, and the refusal is logged", async () => {
  const f = await fixture();
  await f.follow.follow(REMOTE);
  expect(await f.spacesOf(REMOTE)).toBe("SONG_PAGES_DENIED");
  expect(await f.bindings()).toEqual([]);
  expect(f.diagnose).toHaveBeenCalledWith(
    "SONG_PAGES_FOLLOW_FAILED",
    expect.objectContaining({ agentId: REMOTE }),
  );
});

test("an archived conversation is not bound", async () => {
  const f = await fixture();
  f.scopes.set(JETT, { ...f.scopes.get(JETT)!, active: false });
  await f.follow.follow(JETT);
  expect(await f.bindings()).toEqual([]);
});

test("the Owner taking a Space away removes it at once, running or not", async () => {
  const f = await fixture();
  await f.follow.followAll();
  f.busy.add(JETT);

  await f.ownerSaves(f.withAccess("dot-jett", []));

  expect(await f.spacesOf(JETT)).toEqual([]);
  expect(await f.spacesOf(JETT_SECOND)).toEqual([]);
  // Another Bot's conversation keeps its own grant.
  expect(await f.spacesOf(COORDINATOR)).toEqual(["space-marketing"]);
  // And a later pass does not put it back.
  f.busy.clear();
  await f.follow.followAll();
  expect(await f.spacesOf(JETT)).toEqual([]);
});

test("removing a Bot removes its conversations' page access", async () => {
  const f = await fixture();
  await f.follow.followAll();
  await f.ownerSaves((doc) => ({ ...doc, bots: doc.bots.filter((row) => row.id !== "dot-jett") }));
  expect(await f.spacesOf(JETT)).toEqual([]);
});

// A person-made chat is what ties an unenrolled conversation to its Bot, so changing that chat is
// a revocation too: the conversation stops being that Bot's and keeps none of its Spaces.
const withoutChat = (agentId: string) => (doc: SongBotDocument) => ({
  ...doc,
  chats: doc.chats.filter((row) => row.agentId !== agentId),
});
const chatMovedTo = (agentId: string, dotId: string) => (doc: SongBotDocument) => ({
  ...doc,
  chats: doc.chats.map((row) => (row.agentId === agentId ? { ...row, dotId } : row)),
});

test("deleting a person-made chat removes that conversation's access at once", async () => {
  const doc = initialDocument();
  doc.chats.push(chat("dot-coordinator", COORDINATOR_SECOND, "host"));
  const f = await fixture(doc);
  await f.follow.followAll();
  expect(await f.spacesOf(COORDINATOR)).toEqual(["space-marketing"]);
  // Busy, so a later grant cannot hide a removal that reached too far.
  f.busy.add(COORDINATOR);
  f.busy.add(COORDINATOR_SECOND);

  await f.ownerSaves(withoutChat(COORDINATOR));

  expect(await f.spacesOf(COORDINATOR)).toEqual([]);
  // The same Bot's other chat, and another Bot's conversation, keep their grant.
  expect(await f.spacesOf(COORDINATOR_SECOND)).toEqual(["space-marketing"]);
  expect(await f.spacesOf(JETT)).toEqual(["space-marketing"]);
  f.busy.clear();
  await f.follow.followAll();
  expect(await f.spacesOf(COORDINATOR)).toEqual([]);
});

test("moving a chat to a Bot that holds no Space here removes the old Bot's access", async () => {
  const f = await fixture();
  await f.follow.followAll();

  await f.ownerSaves(chatMovedTo(COORDINATOR, "dot-writer"));

  expect(await f.spacesOf(COORDINATOR)).toEqual([]);
  await f.follow.follow(COORDINATOR);
  expect(await f.spacesOf(COORDINATOR)).toEqual([]);
});

test("moving a running chat removes the old access now and adds the new Bot's later", async () => {
  const doc = initialDocument();
  doc.bots.push(bot("dot-private", ["space-private"]));
  const f = await fixture(doc);
  await f.follow.followAll();
  f.busy.add(COORDINATOR);

  await f.ownerSaves(chatMovedTo(COORDINATOR, "dot-private"));

  expect(await f.spacesOf(COORDINATOR)).toEqual([]);
  f.busy.clear();
  await f.follow.follow(COORDINATOR);
  expect(await f.spacesOf(COORDINATOR)).toEqual(["space-private"]);
  expect((await f.bindings()).find((row) => row.agentId === COORDINATOR)).toMatchObject({
    dotId: "dot-private",
    spaceIds: ["space-private"],
  });
});

test.each([
  ["moves to another computer", { serverId: "other-host" }],
  ["points at another agent", { agentId: COORDINATOR_SECOND }],
  ["becomes a label import", { draftId: `host-song-${COORDINATOR}` }],
])("a person-made chat that %s stops granting its old conversation", async (_name, change) => {
  const f = await fixture();
  await f.follow.followAll();
  f.busy.add(COORDINATOR);

  await f.ownerSaves((doc) => ({
    ...doc,
    chats: doc.chats.map((row) => (row.agentId === COORDINATOR ? { ...row, ...change } : row)),
  }));

  expect(await f.spacesOf(COORDINATOR)).toEqual([]);
  expect(await f.spacesOf(JETT)).toEqual(["space-marketing"]);
});

test("removing one of two rows for an agent removes that row's Bot access", async () => {
  const doc = initialDocument();
  doc.chats.push(chat("dot-writer", COORDINATOR, "host"));
  const f = await fixture(doc);
  await f.grantDirectly(COORDINATOR, "dot-coordinator", ["space-marketing"]);
  expect(await f.spacesOf(COORDINATOR)).toEqual(["space-marketing"]);

  await f.ownerSaves((next) => ({
    ...next,
    chats: next.chats.filter(
      (row) => !(row.agentId === COORDINATOR && row.dotId === "dot-coordinator"),
    ),
  }));

  expect(await f.spacesOf(COORDINATOR)).toEqual([]);
});

test("removing a chat row does not touch a conversation the host enrolled as that Bot", async () => {
  const doc = initialDocument();
  doc.chats.push(chat("dot-jett", JETT, "host"));
  const f = await fixture(doc);
  await f.follow.followAll();

  await f.ownerSaves(withoutChat(JETT));

  expect(await f.spacesOf(JETT)).toEqual(["space-marketing"]);
});

test("enrollment as another Bot does not keep a deleted chat's access", async () => {
  const doc = initialDocument();
  // The host enrolled this conversation as the writer; a row and a grant made it the coordinator.
  doc.chats.push(chat("dot-coordinator", WRITER, "host"));
  const f = await fixture(doc);
  await f.grantDirectly(WRITER, "dot-coordinator", ["space-marketing"]);
  expect(await f.spacesOf(WRITER)).toEqual(["space-marketing"]);

  await f.ownerSaves(withoutChat(WRITER));

  expect(await f.spacesOf(WRITER)).toEqual([]);
});

test("unreadable enrollment still removes a deleted chat's access, and is logged", async () => {
  const f = await fixture();
  await f.follow.followAll();
  f.enrollmentStore.readable = false;
  // Only what this save logs; host start already logged the non-owner conversation's refusal.
  f.diagnose.mockClear();

  await f.ownerSaves(withoutChat(COORDINATOR));

  expect(await f.spacesOf(COORDINATOR)).toEqual([]);
  // One from the removal and one from the grant pass that follows it.
  const failure = ["SONG_PAGES_FOLLOW_FAILED", { error: "SONG_RUNTIME_UNAVAILABLE" }];
  expect(f.diagnose.mock.calls).toEqual([failure, failure]);
});

test("a disposed follow adds nothing", async () => {
  const f = await fixture();
  f.follow.dispose();
  await f.follow.followAll();
  expect(await f.bindings()).toEqual([]);
});

test("a failed revocation is logged with a code", async () => {
  const diagnose = vi.fn();
  const follow = createSpaceAccessFollow({
    serverId: "host",
    sync: {
      grant: vi.fn(),
      revoke: vi.fn(async () => {
        throw new Error("SONG_PAGES_UNAVAILABLE");
      }),
    },
    document: async () => initialDocument(),
    enrollments: async () => [],
    idle: async () => true,
    diagnose,
  });
  const before = initialDocument();
  await follow.afterOwnerSave(before, { ...before, bots: [] });
  expect(diagnose).toHaveBeenCalledWith("SONG_PAGES_REVOKE_FAILED", {
    dotId: "dot-jett",
    error: "SONG_PAGES_UNAVAILABLE",
  });
});

test("a turn end is a conversation going from running to idle, once", () => {
  let emit: AgentSubscriber = () => undefined;
  const stop = vi.fn();
  const ended = vi.fn();
  const unsubscribe = watchTurnEnds(
    {
      subscribe: (callback) => {
        emit = callback;
        return stop;
      },
    },
    ended,
  );
  const state = (id: string, lifecycle: string) =>
    emit({ type: "agent_state", agent: { id, lifecycle } } as never);
  state("a", "idle");
  state("a", "running");
  state("a", "running");
  expect(ended).not.toHaveBeenCalled();
  state("a", "idle");
  state("a", "idle");
  state("b", "running");
  state("b", "error");
  state("b", "idle");
  expect(ended.mock.calls).toEqual([["a"]]);
  unsubscribe();
  expect(stop).toHaveBeenCalled();
});
