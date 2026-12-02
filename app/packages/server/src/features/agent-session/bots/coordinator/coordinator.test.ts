import { expect, test, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { BotsAgentSetupService } from "../agent-tools/setup.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "../agent-tools/tools.js";
import {
  buildProjectTeam,
  coordinatorForAgent,
  createCoordinatorHost,
  ROLE_SUMMARY_CHARS,
  type TeamAgent,
} from "./index.js";

const label = (dotId: string, instructions = "x") => ({
  [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name: dotId,
    instructions,
    createdAt: 1,
  }),
});
const LONG = `${"Publish the daily post. ".repeat(40)}SECRET-TAIL`;

function chat(draftId: string, dotId: string, agentId: string, workspaceId: string) {
  return {
    draftId,
    dotId,
    pageId: null,
    title: "t",
    createdAt: 1,
    serverId: "host",
    workspaceId,
    agentId,
  };
}

function document(): SongBotDocument {
  return {
    version: 1,
    bots: [
      {
        id: "dot-writer",
        name: "Writer",
        instructions: LONG,
        spaceId: "space-m",
        authorizedSpaceIds: ["space-m"],
        computerBinding: { serverId: "host", workspaceId: "ws", source: null },
      },
      {
        id: "dot-poster",
        name: "Poster",
        instructions: "Posts on social",
        spaceId: null,
        authorizedSpaceIds: [],
      },
      {
        id: "dot-outsider",
        name: "Outsider",
        instructions: "Other project",
        spaceId: "space-o",
        authorizedSpaceIds: ["space-o"],
      },
      {
        id: "coordinator-project-m",
        name: "Marketing Coordinator",
        instructions: "coordinate",
        spaceId: "space-m",
        authorizedSpaceIds: ["space-m"],
      },
      {
        id: "coordinator-project-o",
        name: "Other Coordinator",
        instructions: "coordinate",
        spaceId: "space-o",
        authorizedSpaceIds: ["space-o"],
      },
    ],
    spaces: [
      { id: "space-m", name: "Marketing Team", description: "" },
      { id: "space-o", name: "Other", description: "" },
    ],
    projects: [
      {
        id: "project-m",
        name: "Marketing",
        spaceId: "space-m",
        dotIds: ["dot-writer", "dot-poster", "ghost"],
      },
      { id: "project-o", name: "Other", spaceId: "space-o", dotIds: ["dot-outsider"] },
      { id: "project-empty", name: "Empty", spaceId: null, dotIds: [] },
    ],
    chats: [
      chat("c1", "coordinator-project-m", "rimuru", "ws-chats"),
      chat("c2", "coordinator-project-o", "other-coord", "ws-chats"),
      chat("c3", "coordinator-project-empty", "empty-coord", "ws-chats"),
      chat("c4", "coordinator-project-gone", "orphan-coord", "ws-chats"),
      chat("c5", "dot-writer", "agent-writer", "ws"),
    ],
  } as unknown as SongBotDocument;
}

const agents: TeamAgent[] = [
  {
    agentId: "agent-writer",
    labels: label("dot-writer", LONG),
    status: "running",
    title: "Writer",
  },
  { agentId: "agent-poster", labels: label("dot-poster"), status: "idle", title: "Poster" },
  { agentId: "agent-outsider", labels: label("dot-outsider"), status: "idle", title: "Outsider" },
  { agentId: "rimuru", labels: {}, status: "running", title: "Rimuru" },
  { agentId: "stranger", labels: {}, status: "idle", title: "Stranger" },
];

function schedule(id: string, agentId: string, status: "active" | "paused" = "active") {
  return {
    id,
    name: id,
    prompt: "p",
    cadence: { type: "cron", expression: "0 7 * * *", timezone: "America/Chicago" },
    target: { type: "agent", agentId },
    status,
    createdAt: "",
    updatedAt: "",
    nextRunAt: "2026-11-23T13:00:00.000Z",
    lastRunAt: null,
    pausedAt: status === "paused" ? "2026-11-22T00:00:00.000Z" : null,
    expiresAt: null,
    maxRuns: null,
    runs: [],
  } as unknown as StoredSchedule;
}
const schedules = [
  schedule("s-writer", "agent-writer"),
  schedule("s-poster", "agent-poster", "paused"),
  schedule("s-outsider", "agent-outsider"),
];

function harness(overrides: { authorize?: () => Promise<boolean> } = {}) {
  const doc = document();
  const host = createCoordinatorHost({
    readDocument: async () => structuredClone(doc),
    agents: async () => agents,
    schedules: async () => schedules,
  });
  const authorize = vi.fn(overrides.authorize ?? (async () => true));
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize,
    launch: async () => {},
    enroll: async () => {},
    publish: async () => {},
    candidates: async () => ({
      agents: agents.map((agent) => ({ ...agent, provider: "opencode" })),
    }),
    assignments: {
      read: async () => ({ generation: 1, document: structuredClone(doc) }),
      write: async () => ({ type: "conflict" as const, generation: 2 }),
    },
    coordinator: host,
  } as unknown as BotsAgentToolsPort;
  const tools = (callerAgentId: string) => {
    const map = new Map<string, PaseoToolDefinition>();
    registerBotsAgentToolsInScope(
      { callerAgentId, agentSchemas: true },
      port,
      (name, config, handler) => {
        map.set(name, { name, ...config, handler });
      },
    );
    return map;
  };
  return { host, tools, authorize };
}

test("a Coordinator is known from the owner's Bots document, not from labels", () => {
  const doc = document();
  expect(coordinatorForAgent(doc, "rimuru")).toEqual({
    dotId: "coordinator-project-m",
    projectId: "project-m",
  });
  // A bot's own chat, an unknown agent and a Coordinator whose project was deleted are not Coordinators.
  expect(coordinatorForAgent(doc, "agent-writer")).toBeNull();
  expect(coordinatorForAgent(doc, "stranger")).toBeNull();
  expect(coordinatorForAgent(doc, "orphan-coord")).toBeNull();
});

test("the roster lists the project's members with role, status, Space and schedules", () => {
  const doc = document();
  const identity = coordinatorForAgent(doc, "rimuru")!;
  const team = buildProjectTeam({ document: doc, identity, agents, schedules })!;
  expect(team.project).toEqual({
    id: "project-m",
    name: "Marketing",
    space: { id: "space-m", name: "Marketing Team" },
  });
  // `ghost` is in the project list but has no row, so it is not reported as a member.
  expect(team.memberCount).toBe(2);
  const writer = team.members.find((row) => row.botId === "dot-writer")!;
  expect(writer).toMatchObject({
    name: "Writer",
    agentId: "agent-writer",
    status: "running",
    defaultSpace: { id: "space-m", name: "Marketing Team" },
    sharesProjectSpace: true,
    computerBound: true,
  });
  expect(writer.role.length).toBeLessThanOrEqual(ROLE_SUMMARY_CHARS);
  expect(JSON.stringify(team)).not.toContain("SECRET-TAIL");
  expect(writer.schedules).toEqual([
    expect.objectContaining({
      id: "s-writer",
      cadence: "0 7 * * * (America/Chicago)",
      paused: false,
    }),
  ]);
  const poster = team.members.find((row) => row.botId === "dot-poster")!;
  expect(poster).toMatchObject({
    sharesProjectSpace: false,
    defaultSpace: null,
    computerBound: false,
  });
  expect(poster.schedules).toEqual([expect.objectContaining({ id: "s-poster", paused: true })]);
  // Nothing of another project appears.
  expect(JSON.stringify(team)).not.toMatch(/outsider|Other|s-outsider/i);
});

test("get_project_team works for a project with zero, one or many bots", async () => {
  const h = harness();
  const call = async (agentId: string) =>
    (await h.tools(agentId).get("get_project_team")!.handler({}, {})).structuredContent as {
      memberCount: number;
      members: unknown[];
    };
  expect((await call("rimuru")).memberCount).toBe(2);
  expect((await call("other-coord")).memberCount).toBe(1);
  expect(await call("empty-coord")).toMatchObject({ memberCount: 0, members: [] });
});

test("get_project_team is refused for anyone who is not a Coordinator", async () => {
  const h = harness();
  for (const caller of ["stranger", "agent-writer", "orphan-coord"]) {
    await expect(h.tools(caller).get("get_project_team")!.handler({}, {})).rejects.toThrow(
      "CHORDS_COORDINATOR_ONLY",
    );
  }
});

test("get_project_team rechecks owner authority and fails when it ends", async () => {
  const h = harness({ authorize: async () => false });
  await expect(h.tools("rimuru").get("get_project_team")!.handler({}, {})).rejects.toThrow(
    "SONG_AGENT_SETUP_DENIED",
  );
});

test("a Coordinator is a Bot caller and never holds owner authority over Bots or Spaces", async () => {
  const h = harness();
  const tools = h.tools("rimuru");
  // Owner-only tools refuse it, exactly as they refuse a descriptor bot.
  await expect(tools.get("remove_bot")!.handler({ botId: "dot-writer" }, {})).rejects.toThrow(
    "SONG_AGENT_SETUP_DENIED",
  );
  await expect(
    tools.get("manage_bots_space")!.handler({ action: "create", name: "New" }, {}),
  ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
  // Staffing stays with the person: a Coordinator proposes roles and never creates a bot.
  await expect(
    tools
      .get("create_bot")!
      .handler({ requestId: "r1", title: "New", instructions: "i", initialPrompt: "go" }, {}),
  ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
  // A Space grant on assign_bot is refused for a Bot caller.
  await expect(
    tools
      .get("assign_bot")!
      .handler({ agentId: "agent-writer", authorizeSpaceIds: ["space-o"] }, {}),
  ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
  // An ordinary agent keeps owner authority (unchanged behavior).
  const owner = h.tools("stranger");
  await expect(owner.get("remove_bot")!.handler({ botId: "dot-writer" }, {})).rejects.not.toThrow(
    "SONG_AGENT_SETUP_DENIED",
  );
});

test("a Coordinator's schedule scope is its own project's live bots only", async () => {
  const h = harness();
  expect([...(await h.host.scope("rimuru"))!].sort()).toEqual(["agent-poster", "agent-writer"]);
  expect([...(await h.host.scope("other-coord"))!]).toEqual(["agent-outsider"]);
  expect(await h.host.scope("empty-coord")).toEqual(new Set());
  // Not a Coordinator: no narrowing, so the ordinary schedule authority is unchanged.
  expect(await h.host.scope("stranger")).toBeNull();
  expect(await h.host.scope("agent-writer")).toBeNull();
});

test("a Coordinator reads only its own project's bots and itself; others are unchanged", async () => {
  const h = harness();
  // In its own project, and itself.
  expect(await h.host.mayRead("rimuru", "agent-writer")).toBe(true);
  expect(await h.host.mayRead("rimuru", "agent-poster")).toBe(true);
  expect(await h.host.mayRead("rimuru", "rimuru")).toBe(true);
  // Another project's bot, another Coordinator and an agent that does not exist are all refused alike.
  expect(await h.host.mayRead("rimuru", "agent-outsider")).toBe(false);
  expect(await h.host.mayRead("rimuru", "other-coord")).toBe(false);
  expect(await h.host.mayRead("rimuru", "no-such-agent")).toBe(false);
  // An ordinary agent and a descriptor bot keep reading anything.
  expect(await h.host.mayRead("stranger", "agent-outsider")).toBe(true);
  expect(await h.host.mayRead("agent-writer", "agent-outsider")).toBe(true);
});
