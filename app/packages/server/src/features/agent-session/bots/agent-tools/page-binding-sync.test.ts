import { expect, test, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import {
  BotsPagesService,
  registerBotsPageToolsInScope,
  type BotsPagesAccess,
  type BotsPagesPersistence,
} from "../pages/index.js";
import { createBotsPagesHost, type BotsAgentScope } from "../pages-host/index.js";
import { OwnerApprovalService } from "../owner-approvals/index.js";
import { BotsAgentSetupService } from "./setup.js";
import { createPageBindingSync } from "./page-binding-sync.js";
import { createGrantSpaceApplier } from "./space-grant.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

/** The approved Bot's own conversation, its second conversation, and an unapproved Bot. */
const AGENT = "agent-researcher";
const PAGE_CHAT = "agent-researcher-page-chat";
const OTHER = "agent-writer";

const descriptor = (dotId: string, name: string) => ({
  [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name,
    instructions: "Work",
    createdAt: 1,
  }),
});

const bot = (id: string, name: string) => ({
  id,
  name,
  instructions: "Work",
  spaceId: null,
  authorizedSpaceIds: [] as string[],
});

/** `space-notes` is held by no computer, as `manage_bots_space` creates it. */
function initialDocument(): SongBotDocument {
  return {
    version: 1,
    bots: [bot("dot-researcher", "Researcher"), bot("dot-writer", "Writer")],
    spaces: [
      { id: "space-notes", name: "Notes", description: "" },
      { id: "space-plans", name: "Plans", description: "" },
      {
        id: "space-far",
        name: "Far",
        description: "",
        hostBinding: { serverId: "other-host", spaceId: "space-far" },
      },
    ],
    projects: [],
    chats: [],
  };
}

async function fixture() {
  let generation = 0;
  let current = initialDocument();
  const assignments = {
    read: async () => ({ generation, document: structuredClone(current) }),
    write: async (expected: number, next: SongBotDocument) => {
      if (expected !== generation) return { type: "conflict" as const, generation };
      generation += 1;
      current = structuredClone(next);
      return { type: "saved" as const, generation, document: structuredClone(current) };
    },
  };
  // Conversations created by another agent: no owner record and no recorded principal.
  const scopes = new Map<string, BotsAgentScope>(
    [AGENT, PAGE_CHAT, OTHER].map((agentId) => [
      agentId,
      { agentId, principalId: null, workspaceId: null, active: true, foreignExecution: false },
    ]),
  );
  const saved = new Map<string, unknown>();
  const persistence: BotsPagesPersistence = {
    load: vi.fn(async (owner) => structuredClone(saved.get(owner) ?? null)),
    save: vi.fn(async (owner, state) => {
      saved.set(owner, structuredClone(state));
    }),
  };
  // The real host decides which conversations may be bound and may use the tools.
  const host = createBotsPagesHost({
    directory: "unused",
    agentScope: async (agentId) => scopes.get(agentId) ?? null,
    principalIsOwner: (id) => id === "local-owner",
    workspaceCurrent: async () => true,
    readTimeline: async () => ({ epoch: "e", sequence: 0, rows: [] }),
  });
  const pages = new BotsPagesService({ persistence });
  const owner: BotsPagesAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: host.authorizeAgent,
  };
  const syncPages = createPageBindingSync({ serverId: "host", pages, access: owner });
  const approvals = new OwnerApprovalService({
    appliers: {
      resume_runtime: { currentStamp: async () => "x", apply: async () => {} },
      grant_computer: { currentStamp: async () => "x", apply: async () => {} },
      grant_space: createGrantSpaceApplier(assignments, syncPages),
    },
  });
  const candidate = (agentId: string, dotId: string, title: string) => ({
    agentId,
    labels: descriptor(dotId, title),
    title,
    status: "idle",
    provider: "codex",
  });
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    launch: async () => {},
    enroll: async () => {},
    publish: async () => {},
    candidates: async () => ({
      agents: [
        { agentId: "parent", labels: {}, status: "idle", provider: "claude" },
        candidate(AGENT, "dot-researcher", "Researcher"),
        candidate(OTHER, "dot-writer", "Writer"),
      ],
    }),
    assignments,
    syncPages,
    control: { approvals, runtime: {} as never },
  } as unknown as BotsAgentToolsPort;
  const tools = new Map<string, PaseoToolDefinition>();
  registerBotsAgentToolsInScope(
    { callerAgentId: "parent", agentSchemas: true },
    port,
    (name, c, h) => tools.set(name, { name, ...c, handler: h }),
  );
  const assign = (input: Record<string, unknown>, agentId = AGENT) =>
    tools.get("assign_bot")!.handler({ agentId, ...input }, {});
  const approveAll = async () => {
    for (const record of await approvals.listPending())
      await approvals.decide(record.id, "approve");
  };
  /** Calls a page tool exactly as the conversation's provider would. */
  const pageTool = async (agentId: string, name: string, input: Record<string, unknown> = {}) => {
    const registered = new Map<string, PaseoToolDefinition>();
    registerBotsPageToolsInScope(
      { callerAgentId: agentId },
      { service: pages, resolveAccess: host.tools.resolveAccess },
      (toolName, c, h) => registered.set(toolName, { name: toolName, ...c, handler: h }),
    );
    return registered.get(name)!.handler(input, {});
  };
  const spacesOf = async (agentId: string) => {
    const result = await pageTool(agentId, "list_authorized_spaces");
    const content = result.structuredContent as { spaces: Array<{ id: string }> };
    return content.spaces.map((space) => space.id);
  };
  const bindingOf = async (agentId: string) => {
    const result = await pages.execute(owner, { action: "list_bindings" });
    return result.type === "bindings"
      ? result.bindings.find((row) => row.agentId === agentId)
      : undefined;
  };
  const bind = (agentId: string, dotId: string, spaceIds: string[], mode: "read" | "write") =>
    pages.execute(owner, {
      action: "bind_agent",
      agentId,
      dotId,
      spaceIds,
      defaultSpaceId: null,
      mode,
      expectedRevision: 0,
    });
  return {
    assign,
    approveAll,
    approvals,
    tools,
    pageTool,
    spacesOf,
    bindingOf,
    bind,
    scopes,
    assignments,
  };
}

const denied = { isError: true, structuredContent: { code: "SONG_PAGES_DENIED" } };

test("approval gives the Bot's existing conversation access to a Space no computer held", async () => {
  const f = await fixture();
  expect(await f.spacesOf(AGENT)).toEqual([]);

  await f.assign({ authorizeSpaceIds: ["space-notes"] });
  const [pending] = await f.approvals.listPending();
  expect(pending!.summary).toBe("Let Researcher use Notes; links Notes to this computer");
  // Asking is not approval: nothing is linked or bound yet.
  expect(await f.pageTool(AGENT, "list_space_pages", { spaceId: "space-notes" })).toMatchObject(
    denied,
  );
  expect((await f.assignments.read()).document.spaces[0]!.hostBinding).toBeUndefined();

  await f.approveAll();

  expect(await f.spacesOf(AGENT)).toEqual(["space-notes"]);
  expect(await f.pageTool(AGENT, "list_space_pages", { spaceId: "space-notes" })).toMatchObject({
    structuredContent: { type: "pages" },
  });
  expect(
    await f.pageTool(AGENT, "create_space_page", {
      requestId: "r1",
      spaceId: "space-notes",
      title: "Plan",
      content: "Hello",
    }),
  ).toMatchObject({ structuredContent: { type: "receipt" } });
  // Recorded in the document, so the Bots screen can revoke it later.
  expect((await f.assignments.read()).document.spaces[0]!.hostBinding).toEqual({
    serverId: "host",
    spaceId: "space-notes",
  });
});

test("a scheduled run of the same conversation keeps the access; another principal does not", async () => {
  const f = await fixture();
  await f.assign({ authorizeSpaceIds: ["space-notes"] });
  await f.approveAll();
  const scope = f.scopes.get(AGENT)!;

  // A scheduled wake records the owner as the run's principal.
  f.scopes.set(AGENT, { ...scope, principalId: "local-owner" });
  expect(await f.spacesOf(AGENT)).toEqual(["space-notes"]);

  for (const refused of [
    { ...scope, principalId: "someone-else" },
    { ...scope, active: false },
    { ...scope, foreignExecution: true },
  ]) {
    f.scopes.set(AGENT, refused);
    expect(await f.pageTool(AGENT, "list_space_pages", { spaceId: "space-notes" })).toMatchObject(
      denied,
    );
  }
});

test("approval reaches no other Bot, conversation or Space", async () => {
  const f = await fixture();
  await f.assign({ authorizeSpaceIds: ["space-plans"] }, OTHER);
  const [writer] = await f.approvals.listPending();
  await f.approvals.decide(writer!.id, "decline");
  await f.assign({ authorizeSpaceIds: ["space-notes"] });
  await f.approveAll();

  expect(await f.spacesOf(OTHER)).toEqual([]);
  expect(await f.spacesOf(PAGE_CHAT)).toEqual([]);
  for (const [agentId, spaceId] of [
    [OTHER, "space-notes"],
    [OTHER, "space-plans"],
    [PAGE_CHAT, "space-notes"],
    [AGENT, "space-plans"],
  ] as const) {
    expect(await f.pageTool(agentId, "list_space_pages", { spaceId })).toMatchObject(denied);
  }
  // The declined Space stayed unlinked.
  expect((await f.assignments.read()).document.spaces[1]!.hostBinding).toBeUndefined();
});

test("a Space linked to another computer is not bound here, and the request says so", async () => {
  const f = await fixture();
  await f.assign({ authorizeSpaceIds: ["space-far"] });
  const [pending] = await f.approvals.listPending();
  expect(pending!.summary).toContain("no page access here to Far (linked to another computer)");
  await f.approveAll();

  expect(await f.bindingOf(AGENT)).toBeUndefined();
  expect((await f.assignments.read()).document.spaces[2]!.hostBinding?.serverId).toBe("other-host");
});

test("a later grant and default keep the chat's mode and leave other conversations alone", async () => {
  const f = await fixture();
  await f.assign({ authorizeSpaceIds: ["space-notes"] }, OTHER);
  await f.approveAll();
  const writerBefore = await f.bindingOf(OTHER);
  // The owner let this conversation read only.
  await f.bind(AGENT, "dot-researcher", ["space-notes"], "read");

  await f.assign({ spaceId: "space-plans" });
  await f.approveAll();

  expect(await f.bindingOf(AGENT)).toMatchObject({
    spaceIds: ["space-notes", "space-plans"],
    defaultSpaceId: "space-plans",
    mode: "read",
  });
  expect(await f.bindingOf(OTHER)).toEqual(writerBefore);
});

test("approving what the conversation already has does not replace its binding", async () => {
  const f = await fixture();
  await f.assign({ authorizeSpaceIds: ["space-notes"] });
  await f.approveAll();
  const before = await f.bindingOf(AGENT);

  await f.assign({ authorizeSpaceIds: ["space-notes"] });
  await f.approveAll();

  expect(await f.bindingOf(AGENT)).toEqual(before);
});

test("a conversation with no default is told to pass spaceId, not that it has no access", async () => {
  const f = await fixture();
  const text = (result: { content: unknown }) => JSON.stringify(result.content);
  expect(text(await f.pageTool(AGENT, "list_space_pages"))).toContain(
    "does not have the Space page access",
  );
  await f.assign({ authorizeSpaceIds: ["space-notes"] });
  await f.approveAll();

  const result = await f.pageTool(AGENT, "list_space_pages");

  expect(result).toMatchObject(denied);
  expect(text(result)).toContain("no default Space. Pass spaceId");
});

test("revoking a Space removes it from every conversation of that Bot, archived ones too", async () => {
  const f = await fixture();
  await f.assign({ authorizeSpaceIds: ["space-notes", "space-plans"] });
  await f.approveAll();
  await f.assign({ authorizeSpaceIds: ["space-notes"] }, OTHER);
  await f.approveAll();
  await f.bind(PAGE_CHAT, "dot-researcher", ["space-notes"], "write");
  f.scopes.set(PAGE_CHAT, { ...f.scopes.get(PAGE_CHAT)!, active: false });

  await f.assign({ revokeSpaceIds: ["space-notes"] });

  expect(await f.spacesOf(AGENT)).toEqual(["space-plans"]);
  expect(await f.pageTool(AGENT, "list_space_pages", { spaceId: "space-notes" })).toMatchObject(
    denied,
  );
  expect((await f.bindingOf(PAGE_CHAT))?.spaceIds).toEqual([]);
  expect(await f.spacesOf(OTHER)).toEqual(["space-notes"]);
});

test("removing a Bot removes its conversations' page access", async () => {
  const f = await fixture();
  await f.assign({ authorizeSpaceIds: ["space-notes"] });
  await f.approveAll();

  await f.tools.get("remove_bot")!.handler({ agentId: AGENT }, {});

  expect(await f.spacesOf(AGENT)).toEqual([]);
});
