// The read seams against a fake host: shared screens get their own shapes from Amble's data, the
// person's standing follows the host's permissions, declined places read as empty and never throw,
// and reading never answers or changes anything.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/data/query-client", () => ({ queryClient: { invalidateQueries: vi.fn() } }));
vi.mock("@/storage/legacy-key-storage", () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));

import * as generatedBots from "../upstream/base/mobile/src/api/generated/bots/bots";
import { apiRequest } from "../upstream/base/mobile/src/api/request";
import { getApprovalSettings, listApprovalRules } from "./api/approval-rules";
import {
  getApprovalPreferences,
  listApprovals,
  listPersonApprovalRules,
  listQuestions,
  listQuestionsInChat,
  offeredDecisions,
} from "./api/approvals";
import { loadApprovalInbox } from "./barrel";
import { approvalChoices } from "../upstream/base/mobile/src/approval-words";
import { loadAttention } from "./api/attention";
import {
  getBot,
  getBotActivity,
  getBotHandoff,
  getBotLifecycle,
  listBotAttention,
  listBots,
} from "./api/bots";
import { listBotApps, listBotGrants } from "./api/bot-grants";
import { listCheckInItems } from "./api/check-ins";
import { listConnections } from "./api/connections";
import { getConversation, listConversations } from "./api/conversations";
import { listDestinations } from "./api/destinations";
import { listDevices } from "./api/devices";
import { listMemories } from "./api/memory";
import { getModelCatalogue } from "./api/models";
import { getBotNotificationSettings } from "./api/notification-settings";
import { listOrganizations } from "./api/organizations";
import { getAppsSetting, getDeployment } from "./api/organization-settings";
import { getCompanySignIn, getPerson, listPeople } from "./api/people";
import { getRoutine, listRoutineRuns, listRoutines } from "./api/routines";
import { getBotSharedUse } from "./api/shared-use";
import { listApps, listAppDirectory } from "./api/apps";
import { listSkills } from "./api/skills";
import { listTasks } from "./api/tasks";
import { listTeamBots } from "./api/team-bots";
import { listTeams } from "./api/teams";
import { authClient } from "./auth";
import { ApiError } from "./errors";
import {
  bindSeamHost,
  type SeamAgent,
  type SeamClient,
  type SeamQuestion,
  type SeamRoom,
} from "./host";
import { kindsForPush, liveOptions, POLL_MS } from "./live";
import { orderBots } from "./order";
import { principal } from "./principal";
import { queries } from "./queries";
import { parseRoster, parseUi, setKeyStoreForTests, UI_KEY, writeRoster, writeUi } from "./storage";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENT_A = "11111111-1111-4111-8111-111111111111";
const AGENT_B = "22222222-2222-4222-8222-222222222222";
const ORPHAN = "33333333-3333-4333-8333-333333333333";

function document() {
  return {
    version: 1 as const,
    bots: [
      {
        id: "writer",
        name: "Writer",
        instructions: "Drafts and edits.",
        spaceId: "space",
        authorizedSpaceIds: ["space"],
        identity: "Writes for you",
        computerBinding: { serverId: "host", workspaceId: null, source: null },
        profileBinding: { serverId: "host", profileId: "profile" },
        modelBinding: { serverId: "host", provider: "claude", model: "opus" },
      },
      { id: "scout", name: "Scout", instructions: "Finds things.", spaceId: null },
    ],
    spaces: [{ id: "space", name: "Space", description: "" }],
    projects: [],
    chats: [
      {
        draftId: "chat-1",
        dotId: "writer",
        pageId: null,
        title: "Launch notes",
        createdAt: 1_000,
        serverId: "host",
        workspaceId: "w",
        agentId: AGENT_A,
      },
      {
        draftId: "chat-2",
        dotId: "scout",
        pageId: null,
        title: "Prices",
        createdAt: 2_000,
        serverId: "host",
        workspaceId: "w",
        agentId: AGENT_B,
      },
    ],
  };
}

function schedule(id: string, agentId: string, patch: Record<string, unknown> = {}) {
  return {
    id,
    name: `Routine ${id}`,
    prompt: "Sum up the week",
    cadence: { type: "cron" as const, expression: "0 9 * * 1", timezone: "Europe/London" },
    target: { type: "agent" as const, agentId },
    status: "active" as const,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    nextRunAt: "2026-12-07T09:00:00.000Z",
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
    ...patch,
  };
}

interface FakeOptions {
  permissions?: string[];
  features?: Record<string, boolean>;
  agents?: SeamAgent[];
  questions?: SeamQuestion[];
  rooms?: SeamRoom[];
  /** Approvals the host lists after the usual two. */
  moreApprovals?: Record<string, unknown>[];
}

function fakeHost(options: FakeOptions = {}) {
  const calls: string[] = [];
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: options.permissions ?? ["daemon.manage", "automation.manage", "workspace.write"],
      features: options.features ?? { botOwnerApprovals: true, botKnowledge: true },
    }),
    bots: vi.fn(async (request: { action: string }) => {
      calls.push(`bots:${request.action}`);
      return { type: "document", generation: 4, document: document() };
    }),
    botOwnerApprovals: vi.fn(async (request: { action: string }) => {
      calls.push(`botOwnerApprovals:${request.action}`);
      return {
        approvals: [
          {
            id: "a1",
            kind: "grant_computer",
            targetBotId: "writer",
            summary: "Use the browser on example.com",
            createdAt: 5_000,
            expiresAt: 9_000,
            actionKind: "send",
            target: { host: "example.com", detail: "Send a form" },
          },
          {
            id: "a2",
            kind: "grant_space",
            targetBotId: "scout",
            summary: "Read the Space",
            createdAt: 6_000,
            expiresAt: 9_000,
            answers: ["once", "always"],
          },
          ...(options.moreApprovals ?? []),
        ],
        outcome: null,
      };
    }),
    botRuntime: vi.fn(),
    botKnowledge: vi.fn(async (request: { action: string; agentId: string }) => {
      calls.push(`botKnowledge:${request.action}:${request.agentId}`);
      return {
        type: "snapshot",
        snapshot: {
          generation: 1,
          binding: null,
          latestCapture: null,
          archive: [],
          proposals: [],
          memories: [
            {
              id: `m-${request.agentId.slice(0, 1)}`,
              title: "Tone",
              text: "Keep it plain.",
              revision: 1,
              enabled: true,
              deleted: false,
              origin: { method: "explicit-save", agentId: request.agentId, createdAt: 10 },
              updatedAt: 20,
            },
            {
              id: "gone",
              title: "Old",
              text: "Removed.",
              revision: 1,
              enabled: true,
              deleted: true,
              origin: { method: "agent-reported", agentId: request.agentId, createdAt: 10 },
              updatedAt: 20,
            },
          ],
        },
      };
    }),
    scheduleList: vi.fn(async () => {
      calls.push("scheduleList");
      return {
        requestId: "r",
        error: null,
        schedules: [
          schedule("s1", AGENT_A),
          schedule("s2", AGENT_B, { status: "paused" }),
          schedule("s3", ORPHAN),
        ],
      };
    }),
    scheduleInspect: vi.fn(async (request: { id: string }) => {
      calls.push(`scheduleInspect:${request.id}`);
      return {
        requestId: "r",
        error: null,
        schedule:
          request.id === "s1"
            ? {
                ...schedule("s1", AGENT_A),
                runs: [
                  {
                    id: "run-1",
                    scheduledFor: "x",
                    startedAt: "2026-12-01T09:00:00.000Z",
                    endedAt: "2026-12-01T09:01:00.000Z",
                    status: "succeeded",
                    agentId: AGENT_A,
                    output: null,
                    error: null,
                  },
                  {
                    id: "run-2",
                    scheduledFor: "x",
                    startedAt: "2026-12-02T09:00:00.000Z",
                    endedAt: null,
                    status: "failed",
                    agentId: AGENT_A,
                    output: null,
                    error: "Timed out",
                  },
                ],
              }
            : null,
      };
    }),
  };
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    agents: () => options.agents ?? [],
    questions: () => options.questions ?? [],
    ...(options.rooms ? { rooms: () => options.rooms ?? [] } : {}),
  });
  return { client, calls };
}

let roster: string | null = null;
beforeEach(() => {
  roster = null;
  setKeyStoreForTests({
    getItem: async () => roster,
    setItem: async (_key, value) => {
      roster = value;
    },
  });
});
afterEach(() => bindSeamHost(null));

describe("the person", () => {
  it("may do what the host's permissions say, and nothing without a host", () => {
    expect(principal()).toEqual({
      canManage: false,
      canAutomate: false,
      canWrite: false,
      mine: true,
    });
    fakeHost({ permissions: ["workspace.write"] });
    expect(principal()).toMatchObject({ canManage: false, canAutomate: false, canWrite: true });
    fakeHost();
    expect(principal()).toMatchObject({ canManage: true, canAutomate: true, canWrite: true });
  });

  it("never has a bearer token", async () => {
    fakeHost();
    expect(await authClient.getAccessToken()).toBeNull();
  });

  it("is the one Owner, in no organization", async () => {
    expect((await getPerson("", "me")).person).toMatchObject({ id: "me", configuredAdmin: true });
    expect((await listPeople("")).people).toHaveLength(1);
    expect(await getCompanySignIn("", "me")).toEqual({ required: false, met: true, providers: [] });
  });
});

describe("Bots", () => {
  it("list the host's Bots with the device's pins and hidden list", async () => {
    fakeHost({ permissions: ["workspace.write"] });
    await writeRoster({ version: 1, pinned: ["writer"], hidden: ["scout"] });
    const { bots, nextCursor } = await listBots("");
    expect(nextCursor).toBeNull();
    expect(bots.map((bot) => [bot.id, bot.pinned, bot.hidden, bot.canManage, bot.mine])).toEqual([
      ["writer", true, false, false, true],
    ]);
    expect(bots[0]).toMatchObject({
      name: "Writer",
      title: "Writes for you",
      roleDescription: "Drafts and edits.",
      defaultModel: { model: "opus" },
      lastConversationAt: new Date(1_000).toISOString(),
    });
    expect((await listBots("", { hidden: true })).bots.map((bot) => bot.id)).toEqual(["scout"]);
  });

  it("list pinned Bots first, then in this device's order, then the host's", async () => {
    expect(
      orderBots([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }], ["d"], ["c", "a"]).map(
        (bot) => bot.id,
      ),
    ).toEqual(["d", "c", "a", "b"]);
    const { client } = fakeHost();
    bindSeamHost({
      serverId: "host",
      client: client as unknown as SeamClient,
      botOrder: () => ["scout", "writer"],
    });
    expect((await listBots("")).bots.map((bot) => bot.id)).toEqual(["scout", "writer"]);
    await writeRoster({ version: 1, pinned: ["writer"], hidden: [] });
    expect((await listBots("")).bots.map((bot) => bot.id)).toEqual(["writer", "scout"]);
  });

  it("never carry the host's authority fields", async () => {
    fakeHost();
    const { bot } = await getBot("", "writer");
    const keys = JSON.stringify(bot);
    for (const field of [
      "authorizedSpaceIds",
      "spaceId",
      "computerBinding",
      "profileBinding",
      "policy",
    ]) {
      expect(keys).not.toContain(field);
    }
  });

  it("refuse a Bot that is not there, in the shared screens' shape", async () => {
    fakeHost();
    await expect(getBot("", "nobody")).rejects.toMatchObject({
      status: 404,
      code: "BOT_NOT_FOUND",
    });
    await expect(getBotLifecycle("", "nobody")).rejects.toBeInstanceOf(ApiError);
  });

  it("read as not paused and telling everything until hosts offer per-Bot settings", async () => {
    fakeHost();
    expect(await getBotLifecycle("", "writer")).toEqual({
      botId: "writer",
      paused: false,
      pausedAt: null,
      notify: "all",
    });
    expect(await getBotNotificationSettings("", "me", "writer")).toEqual({
      botId: "writer",
      notify: "all",
    });
  });

  it("show what a Bot is doing from the agents the app has loaded", async () => {
    fakeHost({
      agents: [
        { id: AGENT_A, title: "Notes", running: true, updatedAt: 3_000, lastMessage: "Drafting" },
        { id: AGENT_B, title: "Prices", running: true, updatedAt: 3_000, lastMessage: null },
      ],
    });
    const activity = await getBotActivity("", "writer");
    expect(activity.inProgress).toEqual([
      expect.objectContaining({
        id: "chat-1",
        title: "Launch notes",
        detail: "Drafting",
        channelId: AGENT_A,
      }),
    ]);
    // Its schedule is lined up under Recurring; another Bot's is not listed.
    expect(activity.scheduled).toEqual([
      expect.objectContaining({
        id: "routine:s1",
        kind: "routine",
        status: "scheduled",
        channelId: null,
        stoppable: false,
        cancellable: false,
      }),
    ]);
    expect(
      (await getBotActivity("", "scout")).scheduled.map((item) => [item.id, item.status]),
    ).toEqual([["routine:s2", "paused"]]);
  });

  it("list a finished chat as Done or Failed, and leave out one still waiting", async () => {
    const settled = (extra: object) => ({
      agents: [
        {
          id: AGENT_A,
          title: "Notes",
          running: false,
          updatedAt: 3_000,
          lastMessage: null,
          ...extra,
        },
      ],
    });
    fakeHost(settled({}));
    expect((await getBotActivity("", "writer")).completed).toEqual([
      expect.objectContaining({ id: "chat-1", status: "done", stoppable: false }),
    ]);
    bindSeamHost(null);
    fakeHost(settled({ failed: true }));
    expect((await getBotActivity("", "writer")).completed).toEqual([
      expect.objectContaining({ status: "failed" }),
    ]);
    bindSeamHost(null);
    fakeHost(settled({ unsettled: true }));
    const waiting = await getBotActivity("", "writer");
    expect([...waiting.inProgress, ...waiting.completed]).toEqual([]);
  });

  it("keep what is running when the computer cannot list schedules", async () => {
    const { client } = fakeHost();
    bindSeamHost({
      serverId: "host",
      client: {
        ...client,
        scheduleList: async () => {
          throw new Error("offline");
        },
      } as unknown as SeamClient,
      agents: () => [
        { id: AGENT_A, title: "Notes", running: true, updatedAt: 3_000, lastMessage: null },
      ],
    });
    const activity = await getBotActivity("", "writer");
    expect(activity.scheduled).toEqual([]);
    expect(activity.inProgress).toHaveLength(1);
  });

  it("answer the same through the shared client's names", () => {
    expect(generatedBots.listBots).toBe(listBots);
    expect(generatedBots.getBot).toBe(getBot);
  });
});

describe("conversations", () => {
  it("list chat links newest first, per Bot and by name", async () => {
    fakeHost({
      agents: [{ id: AGENT_A, title: null, running: true, updatedAt: 9_000, lastMessage: "Done" }],
    });
    const all = await listConversations("");
    expect(all.conversations.map((row) => row.id)).toEqual(["chat-1", "chat-2"]);
    expect(all.conversations[0]).toMatchObject({
      busy: true,
      lastMessage: "Done",
      botIds: ["writer"],
    });
    expect(
      (await listConversations("", { botId: "scout" })).conversations.map((row) => row.id),
    ).toEqual(["chat-2"]);
    expect((await listConversations("", { q: "launch" })).conversations).toHaveLength(1);
    expect((await getConversation("", "chat-2")).conversation).toMatchObject({ name: "Prices" });
    await expect(getConversation("", "missing")).rejects.toMatchObject({ status: 404 });
  });

  it("mark a chat unread while the app still holds attention for its agent", async () => {
    const seen = async (unread: boolean) => {
      bindSeamHost(null);
      fakeHost({
        agents: [
          {
            id: AGENT_A,
            title: null,
            running: false,
            updatedAt: 9_000,
            lastMessage: null,
            ...(unread ? { unread: true } : {}),
          },
        ],
      });
      return (await listConversations("")).conversations.find((row) => row.id === "chat-1")!;
    };
    expect((await seen(true)).lastReadAt).toBeNull();
    const read = await seen(false);
    expect(read.lastReadAt).toBe(read.lastMessageAt);
  });

  it("list a project's team chat beside the Bots' chats, read only", async () => {
    const room: SeamRoom = {
      id: "p1",
      name: "Launch",
      coordinatorId: "coordinator-p1",
      botIds: ["coordinator-p1", "writer"],
      agentId: AGENT_B,
      createdAt: 3_000,
    };
    const { calls } = fakeHost({
      rooms: [room],
      agents: [
        { id: AGENT_B, title: null, running: true, updatedAt: 9_000, lastMessage: "Handed off" },
      ],
    });
    const all = await listConversations("");
    const team = all.conversations.find((row) => row.id === "room:p1");
    expect(team).toMatchObject({
      name: "Launch",
      botIds: ["coordinator-p1", "writer"],
      lastMessage: "Handed off",
      busy: true,
      canRename: false,
    });
    // It is found by name, and under any of its Bots, and nowhere else.
    expect(
      (await listConversations("", { q: "launch" })).conversations.map((row) => row.id),
    ).toContain("room:p1");
    expect(
      (await listConversations("", { botId: "writer" })).conversations.map((row) => row.id),
    ).toContain("room:p1");
    expect(
      (await listConversations("", { botId: "scout" })).conversations.map((row) => row.id),
    ).not.toContain("room:p1");
    expect((await getConversation("", "room:p1")).conversation).toMatchObject({ name: "Launch" });
    // The Coordinator's own chats are the team's: no Bot's chat is listed for it as well.
    bindSeamHost(null);
    fakeHost({ rooms: [{ ...room, coordinatorId: "writer" }] });
    expect((await listConversations("")).conversations.map((row) => row.id)).toEqual([
      "room:p1",
      "chat-2",
    ]);
    bindSeamHost(null);
    fakeHost({ rooms: [room] });
    await expect(getConversation("", "room:other")).rejects.toMatchObject({ status: 404 });
    // A host with no team chats lists none; reading sent no change.
    expect(calls.filter((call) => !call.startsWith("bots:get"))).toEqual([]);
    bindSeamHost(null);
    fakeHost();
    expect((await listConversations("")).conversations.some((row) => row.id === "room:p1")).toBe(
      false,
    );
  });

  it("page with cursors", async () => {
    fakeHost();
    const first = await listConversations("", { limit: 1 });
    expect(first.conversations.map((row) => row.id)).toEqual(["chat-2"]);
    expect(first.nextCursor).toBe("1");
    const second = await listConversations("", { limit: 1, cursor: first.nextCursor! });
    expect(second.conversations.map((row) => row.id)).toEqual(["chat-1"]);
    expect(second.nextCursor).toBeNull();
  });
});

describe("Needs you", () => {
  it("lists owner approvals and offers only the answers the host listed", async () => {
    const { calls } = fakeHost();
    const { approvals } = await listApprovals("", "me");
    expect(approvals.map((row) => [row.id, row.action.botId, row.status])).toEqual([
      ["owner:a1", "writer", "pending"],
      ["owner:a2", "scout", "pending"],
    ]);
    expect(offeredDecisions("owner:a1")).toEqual(["allow_once", "deny"]);
    expect(offeredDecisions("owner:a2")).toEqual(["allow_once", "deny", "allow_always"]);
    expect(offeredDecisions("owner:unknown")).toEqual([]);
    // Reading never decides anything: it lists, then reads which Bot each approval is for.
    expect(calls).toEqual(["botOwnerApprovals:list", "bots:get"]);
  });

  it("gives shared screens only the answers the host listed to draw, with the host's own words", async () => {
    fakeHost({
      moreApprovals: [
        {
          id: "a3",
          kind: "grant_computer",
          targetBotId: "writer",
          summary: "Use the terminal",
          createdAt: 7_000,
          expiresAt: 9_000,
          answers: ["once", "conversation", "always"],
        },
      ],
    });
    const { approvals } = await listApprovals("", "me");
    const drawn = approvals.map((row) => [row.id, approvalChoices(row.action)]);
    expect(drawn).toEqual([
      ["owner:a1", ["allow_once", "deny"]],
      // Only one standing answer listed: the screen draws neither, so nothing unlisted is drawn.
      ["owner:a2", ["allow_once", "deny"]],
      ["owner:a3", ["allow_once", "allow_conversation", "allow_always", "deny"]],
    ]);
    for (const [id, choices] of drawn as [string, string[]][]) {
      for (const choice of choices) expect(offeredDecisions(id)).toContain(choice);
    }
    expect(approvals[0]!.action.args).toEqual({
      summary: "Use the browser on example.com",
      detail: "Send a form",
    });
  });

  it("keeps an approval without Allow once off the shared screens, still waiting", async () => {
    fakeHost({
      moreApprovals: [
        {
          id: "a4",
          kind: "grant_computer",
          targetBotId: "writer",
          summary: "Always use the terminal",
          createdAt: 8_000,
          expiresAt: 9_000,
          answers: ["always"],
        },
      ],
    });
    // A shared screen always draws Allow once, so it never gets a row the host gave none for.
    const { approvals } = await listApprovals("", "me");
    expect(approvals.map((row) => row.id)).toEqual(["owner:a1", "owner:a2"]);
    expect(offeredDecisions("owner:a4")).toEqual([]);
    const inbox = await loadApprovalInbox();
    expect(inbox.requests.map((row) => row.id)).toEqual(["owner:a1", "owner:a2"]);
    expect(inbox.inChat.requests.map((row) => [row.id, row.action.botId])).toEqual([
      ["owner:a4", "writer"],
    ]);
    // It still waits on the person, under its Bot.
    const attention = await loadAttention();
    expect(attention.map((entry) => [entry.botId, entry.approvals.length])).toEqual([
      ["writer", 2],
      ["scout", 1],
    ]);
  });

  it("puts an approval the host names by its agent under the Bot whose chat runs that agent", async () => {
    // Hosts name the agent a computer or Space change is for, not the Bot.
    fakeHost({
      moreApprovals: [
        {
          id: "a5",
          kind: "computer_policy",
          targetBotId: AGENT_B,
          summary: "Loosen computer rules for this Bot",
          createdAt: 8_000,
          expiresAt: 9_000,
        },
        {
          id: "a6",
          kind: "grant_computer",
          targetBotId: ORPHAN,
          summary: "Use the browser",
          createdAt: 8_500,
          expiresAt: 9_000,
        },
      ],
    });
    const { approvals } = await listApprovals("", "me");
    expect(approvals.map((row) => [row.id, row.action.botId])).toEqual([
      ["owner:a1", "writer"],
      ["owner:a2", "scout"],
      ["owner:a5", "scout"],
      // An agent no chat links to a Bot is never shown as some other Bot's.
      ["owner:a6", ""],
    ]);
    const attention = await loadAttention();
    expect(attention.map((entry) => [entry.botId, entry.approvals.length])).toEqual([
      ["scout", 2],
      ["writer", 1],
      ["", 1],
    ]);
  });

  it("asks nothing of a host without owner approvals", async () => {
    const { calls } = fakeHost({ features: {} });
    expect(await listApprovals("", "me")).toEqual({ approvals: [], nextCursor: null });
    expect(calls).toEqual([]);
  });

  it("lists questions from loaded agents under the Bot whose chat asked", async () => {
    fakeHost({
      questions: [
        {
          id: "q1",
          agentId: AGENT_B,
          question: "Which store?",
          createdAt: 7_000,
          answerKey: "Store",
        },
        { id: "q3", agentId: AGENT_B, question: "Pick a colour", createdAt: 7_000 },
        { id: "q2", agentId: ORPHAN, question: "Not a Bot's", createdAt: 7_000 },
      ],
    });
    const { questions } = await listQuestions("", "me");
    // Shared screens get only what a typed answer can answer: they draw an answer box for each.
    expect(questions).toEqual([
      expect.objectContaining({
        id: "q1",
        botId: "scout",
        channelId: AGENT_B,
        question: "Which store?",
      }),
    ]);
    expect(questions[0]!.why).toBeUndefined();
    // One with choices, or several questions, is answered in its chat, and says so.
    expect(await listQuestionsInChat()).toEqual([
      expect.objectContaining({ id: "q3", botId: "scout", why: "Answer this in its chat." }),
    ]);
    const inbox = await loadApprovalInbox();
    expect(inbox.questions.map((row) => row.id)).toEqual(["q1"]);
    expect(inbox.inChat.questions.map((row) => row.id)).toEqual(["q3"]);
    const attention = await loadAttention();
    expect(
      attention.map((entry) => [entry.botId, entry.approvals.length, entry.questions.length]),
    ).toEqual([
      ["scout", 1, 2],
      ["writer", 1, 0],
    ]);
  });

  it("have no plain-language rules or organization rules", async () => {
    expect(await getApprovalPreferences("", "me")).toMatchObject({
      enabled: true,
      autoReview: false,
    });
    expect(await listPersonApprovalRules("", "me")).toEqual({
      approvalRules: [],
      nextCursor: null,
    });
    expect(await listApprovalRules("")).toEqual({ approvalRules: [], nextCursor: null });
    expect(await getApprovalSettings("")).toMatchObject({ customRulesEnabled: false });
  });
});

describe("routines", () => {
  it("are the schedules that run in a Bot's chats", async () => {
    fakeHost();
    const { routines } = await listRoutines("");
    expect(routines.map((row) => [row.id, row.botId, row.enabled])).toEqual([
      ["s1", "writer", true],
      ["s2", "scout", false],
    ]);
    expect(routines[0]).toMatchObject({
      cron: "0 9 * * 1",
      timezone: "Europe/London",
      instruction: "Sum up the week",
      conversation: { id: "chat-1", gone: false },
    });
    expect((await listRoutines("", { botId: "scout" })).routines.map((row) => row.id)).toEqual([
      "s2",
    ]);
    expect((await getRoutine("", "s1")).routine.id).toBe("s1");
    await expect(getRoutine("", "s3")).rejects.toMatchObject({
      status: 404,
      code: "ROUTINE_NOT_FOUND",
    });
    expect(await queries.routine("s3").queryFn()).toBeNull();
  });

  it("list runs newest first", async () => {
    fakeHost();
    const { runs } = await listRoutineRuns("", "s1");
    expect(runs.map((run) => [run.id, run.status, run.error])).toEqual([
      ["run-2", "failed", "Timed out"],
      ["run-1", "succeeded", null],
    ]);
  });
});

describe("memories", () => {
  it("list each Bot's live memories from its bound agent", async () => {
    const { calls } = fakeHost();
    const { memories } = await listMemories("", "me");
    expect(memories.map((memory) => [memory.id, memory.formedBy, memory.content])).toEqual([
      ["m-1", "person", "Keep it plain."],
      ["m-2", "person", "Keep it plain."],
    ]);
    // Who it came from is the person or the Bot, never the memory's own title.
    expect(memories.map((memory) => memory.provenance)).toEqual(["You", "You"]);
    expect(calls).toContain(`botKnowledge:snapshot:${AGENT_A}`);
  });

  it("are empty on a host without Bot knowledge", async () => {
    fakeHost({ features: {} });
    expect(await listMemories("", "me")).toEqual({ memories: [], nextCursor: null });
  });
});

describe("declined and not-yet-shown places", () => {
  it("read as empty, Owner-shaped data and never throw, even with no host", async () => {
    const reads: [string, () => Promise<unknown>][] = [
      ["teams", () => listTeams("")],
      ["team-bots", () => listTeamBots("")],
      ["destinations", () => listDestinations("", "me")],
      ["organizations", () => listOrganizations()],
      ["devices", () => listDevices("", "me")],
      ["shared-use", () => getBotSharedUse("", "writer")],
      ["deployment", () => getDeployment("")],
      ["apps-setting", () => getAppsSetting("")],
      ["handoff", () => getBotHandoff("", "writer")],
      ["attention", () => listBotAttention("", "me")],
      ["skills", () => listSkills("")],
      ["apps", () => listApps("")],
      ["directory", () => listAppDirectory("")],
      ["connections", () => listConnections("", "me")],
      ["grants", () => listBotGrants("", "writer")],
      ["bot-apps", () => listBotApps("", "writer")],
      ["tasks", () => listTasks("")],
      ["check-ins", () => listCheckInItems("")],
    ];
    for (const [name, read] of reads) {
      await expect(read(), name).resolves.toBeDefined();
    }
    expect(await getDeployment("")).toMatchObject({ edition: "personal", ssoRequired: false });
  });

  it("refuse what Amble does not offer with the refusal shape", async () => {
    await expect(getModelCatalogue("")).rejects.toMatchObject({
      status: 501,
      code: "NOT_AVAILABLE_IN_AMBLE",
    });
    await expect(apiRequest("/api/v2/organizations/x/bots")).rejects.toMatchObject({ status: 501 });
  });
});

describe("host refusals", () => {
  it("say a computer is needed when none is connected", async () => {
    await expect(listBots("")).rejects.toMatchObject({ status: 503, code: "HOST_UNAVAILABLE" });
  });

  it("carry the host's code", async () => {
    const { client } = fakeHost();
    client.bots.mockRejectedValueOnce(new Error("BOTS_DENIED"));
    await expect(listBots("")).rejects.toMatchObject({ status: 403, code: "BOTS_DENIED" });
  });
});

describe("freshness", () => {
  it("polls a visible screen every 10 seconds and a hidden one never", () => {
    expect(POLL_MS).toBe(10_000);
    expect(liveOptions(true)).toMatchObject({
      refetchInterval: 10_000,
      refetchIntervalInBackground: false,
    });
    expect(liveOptions(false).refetchInterval).toBe(false);
    expect(kindsForPush("agent_permission_request")).toEqual(["approvals", "needsYou"]);
    expect(kindsForPush("something_else")).toEqual([]);
  });

  it("keeps only Bot ids on the device", async () => {
    expect(parseRoster("not json")).toEqual({ version: 1, pinned: [], hidden: [] });
    expect(
      parseRoster(JSON.stringify({ version: 1, pinned: ["a"], hidden: [], token: "x" })),
    ).toEqual({
      version: 1,
      pinned: ["a"],
      hidden: [],
    });
    await expect(writeRoster({ version: 1, pinned: [""], hidden: [] })).rejects.toThrow();
  });

  it("keep the layout choice under its own key, the new layout unless one is saved", async () => {
    expect(parseUi(null)).toEqual({ version: 1, layout: "next" });
    expect(parseUi("not json")).toEqual({ version: 1, layout: "next" });
    expect(parseUi(JSON.stringify({ version: 1, layout: "sideways" }))).toEqual({
      version: 1,
      layout: "next",
    });
    // A layout this device saved still wins over the default.
    expect(parseUi(JSON.stringify({ version: 1, layout: "current" }))).toEqual({
      version: 1,
      layout: "current",
    });
    const written: [string, string][] = [];
    setKeyStoreForTests({
      getItem: async () => null,
      setItem: async (key, value) => {
        written.push([key, value]);
      },
    });
    await writeUi({ version: 1, layout: "next" });
    expect(written).toEqual([[UI_KEY, JSON.stringify({ version: 1, layout: "next" })]]);
    expect(UI_KEY).toBe("amble-bots-ui-v1");
  });
});

describe("the seams", () => {
  it("open no network channel of their own", () => {
    const list = (folder: string): string[] =>
      readdirSync(folder).flatMap((entry) => {
        const full = path.join(folder, entry);
        return statSync(full).isDirectory() ? list(full) : [full];
      });
    const channel = /\bfetch\s*\(|\bnew\s+WebSocket\b|\bXMLHttpRequest\b|\bEventSource\b/;
    const opening = list(HERE)
      .filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith(".test.ts"))
      .filter((file) => channel.test(readFileSync(file, "utf8")));
    expect(opening).toEqual([]);
  });
});
