import { expect, test, vi } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import type { BotDocument } from "@getpaseo/protocol/bots";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { OwnerApprovalService } from "../owner-approvals/index.js";
import { BotsAgentSetupService } from "./setup.js";
import { createGrantSpaceApplier } from "./space-grant.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const descriptor = {
  version: 1 as const,
  dotId: "dot-researcher",
  name: "Researcher",
  instructions: "Find public threads",
  createdAt: 1,
};

function document(): BotDocument {
  return {
    version: 1,
    bots: [
      {
        id: "dot-researcher",
        name: "Researcher",
        instructions: "Find public threads",
        spaceId: null,
        authorizedSpaceIds: [],
      },
    ],
    spaces: [{ id: "space-notes", name: "Notes", description: "" }],
    projects: [{ id: "project-launch", name: "Launch", spaceId: "space-notes", dotIds: [] }],
    chats: [
      {
        draftId: "chat-1",
        dotId: "dot-researcher",
        pageId: null,
        title: "First task",
        createdAt: 1,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "agent-researcher",
      },
    ],
  };
}

function fixture(overrides: { document?: BotDocument; conflictOnce?: boolean } = {}) {
  let generation = 0;
  let current = overrides.document ?? document();
  let conflicts = overrides.conflictOnce ? 1 : 0;
  const store = {
    read: vi.fn(async () => ({ generation, document: structuredClone(current) })),
    write: vi.fn(async (expected: number, next: BotDocument) => {
      if (conflicts > 0) {
        conflicts -= 1;
        generation += 1;
        return { type: "conflict" as const, generation };
      }
      if (expected !== generation) return { type: "conflict" as const, generation };
      generation += 1;
      current = structuredClone(next);
      return { type: "saved" as const, generation, document: structuredClone(current) };
    }),
  };
  const authorize = vi.fn(async (_caller: string, _target?: string) => true);
  const port = {
    service: new BotsAgentSetupService({
      load: async () => null,
      save: async () => {},
    }),
    authorize,
    launch: async () => {},
    enroll: vi.fn(async () => {}),
    publish: async () => {},
    candidates: async () => ({
      agents: [
        { agentId: "parent", labels: {}, status: "idle", provider: "claude" },
        {
          agentId: "agent-researcher",
          labels: { [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) },
          title: "Researcher",
          status: "idle",
          provider: "codex",
          model: "gpt-6.1",
        },
      ],
    }),
    assignments: store,
    removeBotSchedules: vi.fn(async () => ({ deleted: 2 })),
  } as unknown as BotsAgentToolsPort;
  return { port, store, authorize, tools: collect(port) };
}

function collect(
  port: BotsAgentToolsPort,
  scope = { callerAgentId: "parent", agentSchemas: true },
) {
  const tools = new Map<string, PaseoToolDefinition>();
  registerBotsAgentToolsInScope(scope, port, (name, config, handler) => {
    tools.set(name, { name, ...config, handler });
  });
  return tools;
}

test("management tools require an assignment store and the same caller schema scope", () => {
  const f = fixture();
  expect([...f.tools.keys()]).toEqual([
    "create_bot",
    "list_bots",
    "offer_check_in",
    "suggest_instructions",
    "suggest_setup_change",
    "show_bar_chart",
    "show_line_chart",
    "show_pie_chart",
    "show_progress",
    "show_table",
    "show_record",
    "show_metrics",
    "show_checklist",
    "show_notice",
    "show_quote",
    "show_choices",
    "show_review",
    "show_form",
    "show_places",
    "show_page",
    "show_image",
    "show_activity_report",
    "manage_bots_project",
    "manage_bots_project_members",
    "get_bots_project",
    "manage_bots_space",
    "list_bot_assignments",
    "assign_bot",
    "remove_bot",
  ]);
  expect([...collect({ ...f.port, assignments: undefined }).keys()]).toEqual([
    "create_bot",
    "list_bots",
    "offer_check_in",
    "suggest_instructions",
    "suggest_setup_change",
    "show_bar_chart",
    "show_line_chart",
    "show_pie_chart",
    "show_progress",
    "show_table",
    "show_record",
    "show_metrics",
    "show_checklist",
    "show_notice",
    "show_quote",
    "show_choices",
    "show_review",
    "show_form",
    "show_places",
    "show_page",
    "show_image",
    "show_activity_report",
  ]);
  expect([
    ...collect(f.port, { callerAgentId: "parent", agentSchemas: true, voiceOnly: true }).keys(),
  ]).toEqual([]);
  expect([...collect(f.port, { callerAgentId: undefined, agentSchemas: true }).keys()]).toContain(
    "assign_bot",
  );
});

test("list_bot_assignments reports assignments and catalogs without granting access", async () => {
  const f = fixture();
  const result = await f.tools.get("list_bot_assignments")!.handler({}, {});
  expect(result.structuredContent).toMatchObject({
    assignmentStatus: "ready",
    generation: 0,
    bots: [
      {
        agentId: "agent-researcher",
        dotId: "dot-researcher",
        synced: true,
        spaceId: null,
        projectIds: [],
      },
    ],
    projects: [{ id: "project-launch", name: "Launch", spaceId: "space-notes", botIds: [] }],
    spaces: [{ id: "space-notes", name: "Notes", description: "" }],
  });
});

test("list_bot_assignments marks an unsynced device-only bot instead of inventing assignment", async () => {
  const f = fixture({
    document: { version: 1, bots: [], spaces: [], projects: [], chats: [] },
  });
  const result = await f.tools.get("list_bot_assignments")!.handler({}, {});
  expect(result.structuredContent).toMatchObject({
    bots: [{ agentId: "agent-researcher", dotId: "dot-researcher", synced: false, projectIds: [] }],
  });
});

test("assign_bot retries one stale generation and reports the saved revision", async () => {
  const f = fixture({ conflictOnce: true });
  const result = await f.tools
    .get("assign_bot")!
    .handler({ agentId: "agent-researcher", addProjectIds: ["project-launch"] }, {});
  expect(f.store.write).toHaveBeenCalledTimes(2);
  expect(result.structuredContent).toMatchObject({
    agentId: "agent-researcher",
    dotId: "dot-researcher",
    generation: 2,
    synced: true,
    spaceId: null,
    projectIds: ["project-launch"],
  });
});

function withApprovals(f: ReturnType<typeof fixture>) {
  const approvals = new OwnerApprovalService({
    appliers: {
      resume_runtime: { currentStamp: async () => "x", apply: async () => {} },
      grant_computer: { currentStamp: async () => "x", apply: async () => {} },
      grant_space: createGrantSpaceApplier(f.port.assignments!),
    },
  });
  const port = {
    ...f.port,
    control: { approvals, runtime: {} as never },
  } as unknown as BotsAgentToolsPort;
  return { approvals, tools: collect(port) };
}

test("authorizing a Space is prepared for the owner and applies only after approval", async () => {
  const f = fixture();
  const g = withApprovals(f);
  const result = await g.tools
    .get("assign_bot")!
    .handler(
      { agentId: "agent-researcher", spaceId: "space-notes", addProjectIds: ["project-launch"] },
      {},
    );
  expect(result.structuredContent).toMatchObject({
    status: "awaiting_owner_approval",
    projectIds: ["project-launch"],
    spaceId: null,
    authorizedSpaceIds: [],
  });
  const [pending] = await g.approvals.listPending();
  expect(pending).toMatchObject({ kind: "grant_space", summary: "Let Researcher use Notes" });
  await g.approvals.decide(pending!.id, "approve");
  const after = await f.port.assignments!.read();
  expect(after.document.bots[0]).toMatchObject({
    spaceId: "space-notes",
    authorizedSpaceIds: ["space-notes"],
  });
});

test("a Space grant fails the approval if the bot's Spaces changed meanwhile", async () => {
  const f = fixture();
  const g = withApprovals(f);
  await g.tools
    .get("assign_bot")!
    .handler({ agentId: "agent-researcher", authorizeSpaceIds: ["space-notes"] }, {});
  const [pending] = await g.approvals.listPending();
  const state = await f.port.assignments!.read();
  await f.port.assignments!.write(state.generation, {
    ...state.document,
    bots: state.document.bots.map((bot) =>
      Object.assign({}, bot, { authorizedSpaceIds: ["space-notes"] }),
    ),
  });
  await expect(g.approvals.decide(pending!.id, "approve")).rejects.toMatchObject({
    code: "OWNER_APPROVAL_STALE",
  });
});

test("revoking applies at once and a mixed request validates before any effect", async () => {
  const f = fixture();
  const g = withApprovals(f);
  await expect(
    g.tools.get("assign_bot")!.handler(
      {
        agentId: "agent-researcher",
        authorizeSpaceIds: ["space-notes"],
        revokeSpaceIds: ["space-notes"],
      },
      {},
    ),
  ).rejects.toThrow("CHORDS_BOT_ASSIGNMENT_INVALID");
  expect(f.store.write).not.toHaveBeenCalled();
  expect(await g.approvals.listPending()).toEqual([]);
});

test("a host without owner approvals refuses to grant a Space but still narrows", async () => {
  const f = fixture();
  await expect(
    f.tools.get("assign_bot")!.handler({ agentId: "agent-researcher", spaceId: "space-notes" }, {}),
  ).rejects.toThrow("CHORDS_CONTROL_UNAVAILABLE");
  expect(f.store.write).not.toHaveBeenCalled();
});

test("a Chords bot may join a project but cannot grant a Space or remove a bot", async () => {
  const f = fixture();
  const asBot = collect(f.port, { callerAgentId: "agent-researcher", agentSchemas: true });
  const joined = await asBot
    .get("assign_bot")!
    .handler({ agentId: "agent-researcher", addProjectIds: ["project-launch"] }, {});
  expect(joined.structuredContent).toMatchObject({
    projectIds: ["project-launch"],
    spaceId: null,
  });
  await expect(
    asBot
      .get("assign_bot")!
      .handler({ agentId: "agent-researcher", authorizeSpaceIds: ["space-notes"] }, {}),
  ).rejects.toThrow("BOT_AGENT_SETUP_DENIED");
  await expect(
    asBot.get("remove_bot")!.handler({ agentId: "agent-researcher" }, {}),
  ).rejects.toThrow("BOT_AGENT_SETUP_DENIED");
});

test("assign_bot denies a revoked target before writing", async () => {
  const f = fixture();
  f.authorize.mockImplementation(async (_caller: string, target?: string) => target === undefined);
  await expect(
    f.tools
      .get("assign_bot")!
      .handler({ agentId: "agent-researcher", addProjectIds: ["project-launch"] }, {}),
  ).rejects.toThrow("BOT_AGENT_SETUP_DENIED");
  expect(f.store.write).not.toHaveBeenCalled();
});

test("assign_bot adopts a canonical bot that has no host-document row", async () => {
  const f = fixture({ document: { ...document(), bots: [] } });
  const result = await f.tools
    .get("assign_bot")!
    .handler({ agentId: "agent-researcher", addProjectIds: ["project-launch"] }, {});
  expect(result.structuredContent).toMatchObject({
    synced: true,
    projectIds: ["project-launch"],
  });
  const state = await f.port.assignments!.read();
  expect(state.document.bots).toMatchObject([
    {
      id: "dot-researcher",
      name: "Researcher",
      instructions: "Find public threads",
      spaceId: null,
    },
  ]);
});

test("remove_bot drops Chords references but leaves the canonical agent alone", async () => {
  const f = fixture();
  const result = await f.tools.get("remove_bot")!.handler({ agentId: "agent-researcher" }, {});
  expect(result.structuredContent).toMatchObject({
    removed: true,
    generation: 1,
    schedulesDeleted: 2,
  });
  expect(f.port.removeBotSchedules).toHaveBeenCalledWith("dot-researcher");
  expect(f.store.write).toHaveBeenCalledOnce();
  expect(f.port.enroll).not.toHaveBeenCalled();
  const saved = (f.store.write.mock.calls[0]?.[1] ?? null) as BotDocument | null;
  expect(saved).toMatchObject({
    bots: [],
    chats: [],
    projects: [{ id: "project-launch", dotIds: [] }],
  });
});

test("remove_bot by botId removes a leftover row but refuses one a live agent backs", async () => {
  const base = document();
  const orphan = { ...base.bots[0]!, id: "dot-orphan", name: "Orphan" };
  const f = fixture({ document: { ...base, bots: [...base.bots, orphan] } });
  const remove = f.tools.get("remove_bot")!;
  await expect(remove.handler({ botId: "dot-researcher" }, {})).rejects.toThrow(
    "CHORDS_BOT_STILL_ACTIVE",
  );
  await expect(
    remove.handler({ botId: "dot-researcher", agentId: "agent-researcher" }, {}),
  ).rejects.toThrow("CHORDS_BOT_ASSIGNMENT_INVALID");
  const result = await remove.handler({ botId: "dot-orphan" }, {});
  expect(result.structuredContent).toMatchObject({ removed: true, dotId: "dot-orphan" });
  const saved = (f.store.write.mock.calls[0]?.[1] ?? null) as BotDocument | null;
  expect(saved?.bots.map((bot) => bot.id)).toEqual(["dot-researcher"]);
});

test("remove_bot keeps the row and reports failure when schedules remain", async () => {
  const f = fixture();
  vi.mocked(f.port.removeBotSchedules!).mockRejectedValueOnce(
    new Error("CHORDS_BOT_SCHEDULE_REMOVAL_FAILED"),
  );
  await expect(
    f.tools.get("remove_bot")!.handler({ agentId: "agent-researcher" }, {}),
  ).rejects.toThrow("CHORDS_BOT_SCHEDULE_REMOVAL_FAILED");
  expect(f.store.write).not.toHaveBeenCalled();
});

test("remove_bot of a row that is not on this computer deletes no schedules", async () => {
  const f = fixture();
  await expect(f.tools.get("remove_bot")!.handler({ botId: "dot-absent" }, {})).rejects.toThrow(
    "CHORDS_BOT_NOT_SYNCED",
  );
  expect(f.port.removeBotSchedules).not.toHaveBeenCalled();
  expect(f.store.write).not.toHaveBeenCalled();
});

test("management tools stay denied when the caller is unbound", async () => {
  const f = fixture();
  const unbound = collect(f.port, { callerAgentId: undefined, agentSchemas: true });
  await expect(
    unbound
      .get("assign_bot")!
      .handler({ agentId: "agent-researcher", addProjectIds: ["project-launch"] }, {}),
  ).rejects.toThrow("BOT_AGENT_SETUP_DENIED");
});
