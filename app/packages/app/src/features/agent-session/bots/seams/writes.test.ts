// The write seams against a fake host. Every change goes to the host through a message Amble
// already sends, and the host stays the judge: the seams never decide what the person may do, never
// answer an approval by themselves, never offer an answer the host did not list, never write what
// gives a Bot access, and refuse what Amble does not offer with the refusal shape. Answers need the
// person's own press, typed answers go only to what the host lists as a question, Delete needs the
// person's yes, and one operation never reads from one host and saves to another.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/data/query-client", () => ({ queryClient: { invalidateQueries: vi.fn() } }));
vi.mock("@/storage/legacy-key-storage", () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));

import * as appAccessRequests from "./api/app-access-requests";
import * as approvalRules from "./api/approval-rules";
import * as approvals from "./api/approvals";
import * as apps from "./api/apps";
import * as attention from "./api/attention";
import * as botGrants from "./api/bot-grants";
import * as bots from "./api/bots";
import * as checkIns from "./api/check-ins";
import * as components from "./api/components";
import * as computers from "./api/computers";
import * as connections from "./api/connections";
import * as conversations from "./api/conversations";
import * as destinations from "./api/destinations";
import * as devices from "./api/devices";
import * as followUps from "./api/follow-ups";
import * as memory from "./api/memory";
import * as models from "./api/models";
import * as notificationSettings from "./api/notification-settings";
import * as organizationSettings from "./api/organization-settings";
import * as organizations from "./api/organizations";
import * as people from "./api/people";
import * as reactions from "./api/reactions";
import * as routines from "./api/routines";
import * as savedLogins from "./api/saved-logins";
import * as sharedUse from "./api/shared-use";
import * as skills from "./api/skills";
import * as tasks from "./api/tasks";
import * as teamBots from "./api/team-bots";
import * as teams from "./api/teams";
import { authClient } from "./auth";
import { loadApprovalInbox, loadApprovalSettings } from "./barrel";
import { ApiError } from "./errors";
import { changeBotsDocument, type BotChat } from "./api/shared";
import * as approvalBindings from "./bindings/approvals";
import * as botBindings from "./bindings/bots";
import {
  bindSeamHost,
  sendToHost,
  type SeamClient,
  type SeamHost,
  type SeamQuestion,
  type SeamRequest,
} from "./host";
import {
  askToDeleteBot,
  notePersonPress,
  PRESS_WINDOW_MS,
  pressedByPerson,
  takePersonPress,
  type PersonPress,
} from "./person";
import { setKeyStoreForTests } from "./storage";
import * as generatedFollowUps from "../upstream/base/mobile/src/api/generated/follow-ups/follow-ups";
import * as generatedComputers from "../upstream/base/mobile/src/api/generated/computers/computers";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.resolve(HERE, "../upstream/base");
const AGENT_A = "11111111-1111-4111-8111-111111111111";
const AGENT_B = "22222222-2222-4222-8222-222222222222";
const ORPHAN = "33333333-3333-4333-8333-333333333333";
const AGENT_C = "44444444-4444-4444-8444-444444444444";
const AUTHORITY = [
  "authorizedSpaceIds",
  "spaceId",
  "computerBinding",
  "profileBinding",
  "policy",
] as const;

function document() {
  return {
    version: 1 as const,
    bots: [
      {
        id: "writer",
        name: "Writer",
        instructions: "Drafts and edits.",
        composerDraftId: "draft-writer",
        spaceId: "space",
        authorizedSpaceIds: ["space", "space-2"],
        identity: "Writes for you",
        policy: { research: true, memory: true, connectedApps: true, learning: true },
        computerBinding: { serverId: "host", workspaceId: null, source: null },
        profileBinding: { serverId: "host", profileId: "profile" },
        modelBinding: { serverId: "host", provider: "claude", model: "opus" },
        mascot: "pet:fox",
      },
      { id: "scout", name: "Scout", instructions: "Finds things.", spaceId: null },
    ],
    spaces: [
      { id: "space", name: "Space", description: "" },
      { id: "space-2", name: "Other", description: "" },
    ],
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
        serverId: "elsewhere",
        workspaceId: "w",
        agentId: AGENT_B,
      },
      {
        draftId: "chat-3",
        dotId: "scout",
        pageId: null,
        title: "Not started",
        createdAt: 500,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
    ],
  };
}

function storedSchedule(id: string, agentId: string, runs: unknown[] = []) {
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
    runs,
  };
}

const RUNNING = {
  id: "run-live",
  scheduledFor: "x",
  startedAt: "2026-12-03T09:00:00.000Z",
  endedAt: null,
  status: "running",
  agentId: AGENT_A,
  output: null,
  error: null,
};

const APPROVAL_ROWS = [
  {
    id: "a1",
    kind: "grant_computer",
    targetBotId: "writer",
    summary: "Use the browser on example.com",
    createdAt: 5_000,
    expiresAt: 9_000,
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
];

function outcomeOf(request: { action: string; decision?: string }) {
  if (request.action !== "decide") return null;
  return request.decision === "approve" ? "approved" : "declined";
}

function inspected(id: string) {
  if (id === "orphan") return storedSchedule("orphan", ORPHAN);
  if (id === "busy") return storedSchedule("busy", AGENT_A, [RUNNING]);
  return storedSchedule(id, AGENT_A);
}

/** A request the fake host lists as pending on an agent. */
interface PendingRequest {
  id: string;
  kind: "tool" | "plan" | "question" | "mode" | "other";
  input?: Record<string, unknown>;
}

interface FakeOptions {
  permissions?: string[];
  questions?: SeamQuestion[];
  requests?: SeamRequest[];
  /** What the host lists as pending; by default each question above, as a question. */
  pending?: PendingRequest[];
  removeBot?: SeamHost["removeBot"];
  /** The frame's naming of the Bot New Bot started. */
  nameNewBot?: SeamHost["nameNewBot"];
  /** More chats in the host's Bots document. */
  chats?: BotChat[];
  serverId?: string;
  /** The owner approvals the host lists, in place of the usual two. */
  approvals?: unknown[];
  /** The features the host advertises, in place of the usual three. */
  features?: Record<string, boolean>;
  /** More Bots in the host's Bots document. */
  bots?: Array<{ id: string; name: string; instructions: string; spaceId: null }>;
}

const DIGEST = "a".repeat(64);

/** A fake host call whose answer a test replaces. */
type Loose = ReturnType<typeof vi.fn<(request: { action: string }) => Promise<unknown>>>;

/** Every request the fake host received, with what it was asked. */
type Sent = Array<[method: string, ...args: unknown[]]>;

function fakeHost(options: FakeOptions = {}) {
  const sent: Sent = [];
  let generation = 4;
  let current = document();
  current.chats.push(...((options.chats ?? []) as typeof current.chats));
  current.bots.push(...((options.bots ?? []) as typeof current.bots));
  const pending =
    options.pending ??
    (options.questions ?? []).map((question) => ({
      id: question.id,
      kind: "question" as const,
      input: { ...question.input },
    }));
  const record =
    <A extends unknown[], R>(method: string, answer: (...args: A) => R | Promise<R>) =>
    (...args: A) => {
      sent.push([method, ...args]);
      return answer(...args);
    };
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: options.permissions ?? ["daemon.manage", "automation.manage", "workspace.write"],
      features: options.features ?? {
        botOwnerApprovals: true,
        botKnowledge: true,
        botRuntime: true,
      },
    }),
    fetchAgent: vi.fn(
      record("fetchAgent", async (input: { agentId: string }) => ({
        agent: {
          id: input.agentId,
          workspaceId: "w",
          archivedAt: null,
          pendingPermissions: pending,
        },
      })),
    ),
    bots: vi.fn(
      record(
        "bots",
        async (request: { action: string; expectedGeneration?: number; document?: unknown }) => {
          if (request.action === "save") {
            if (request.expectedGeneration !== generation) return { type: "conflict", generation };
            generation += 1;
            current = request.document as ReturnType<typeof document>;
          }
          return { type: "document", generation, document: current };
        },
      ),
    ),
    botOwnerApprovals: vi.fn(
      record("botOwnerApprovals", async (request: { action: string; decision?: string }) => ({
        approvals: request.action === "list" ? (options.approvals ?? APPROVAL_ROWS) : [],
        outcome: outcomeOf(request),
      })),
    ),
    botRuntime: vi.fn(
      record("botRuntime", async () => ({ durability: "confirmed", enrollment: null })),
    ),
    botKnowledge: vi.fn(
      record("botKnowledge", async (request: { action: string; agentId: string }) => {
        if (request.action === "list_skills") {
          return {
            type: "skills",
            skills:
              request.agentId === AGENT_A
                ? [
                    { id: "weekly-recap", name: "Weekly recap", revision: DIGEST },
                    { id: "shared", projectId: "p1", name: "Shared", revision: DIGEST },
                  ]
                : [{ id: "weekly-recap", name: "Weekly recap", revision: DIGEST }],
          };
        }
        if (request.action === "read_skill") {
          const read = request as unknown as { skillId: string; projectId?: string };
          return {
            type: "skill",
            skill: {
              id: read.skillId,
              ...(read.projectId ? { projectId: read.projectId } : {}),
              name: "Weekly recap",
              revision: DIGEST,
              content: "Summarise the week. Token sk-abcdefghijklmnopqrstuvwx1234567890.",
            },
          };
        }
        if (request.action === "save_memory") {
          const saved = request as unknown as { memoryId: string; text: string; enabled: boolean };
          return {
            type: "memory",
            memory: {
              id: saved.memoryId,
              title: "Tone",
              text: saved.text,
              revision: 4,
              enabled: saved.enabled,
              deleted: false,
              origin: { method: "explicit-save", agentId: request.agentId, createdAt: 10 },
              updatedAt: 30,
            },
          };
        }
        return {
          type: "snapshot",
          snapshot: {
            generation: 1,
            binding: null,
            latestCapture: null,
            archive: [],
            proposals: [],
            memories:
              request.agentId === AGENT_A
                ? [
                    {
                      id: "m-tone",
                      title: "Tone",
                      text: "Keep it plain.",
                      revision: 3,
                      enabled: true,
                      deleted: false,
                      origin: { method: "explicit-save", agentId: AGENT_A, createdAt: 10 },
                      updatedAt: 20,
                    },
                  ]
                : [],
          },
        };
      }),
    ),
    scheduleList: vi.fn(
      record("scheduleList", async () => ({ requestId: "r", error: null, schedules: [] })),
    ),
    scheduleInspect: vi.fn(
      record("scheduleInspect", async (request: { id: string }) => ({
        requestId: "r",
        error: null,
        schedule: inspected(request.id),
      })),
    ),
    scheduleCreate: vi.fn(
      record("scheduleCreate", async (request: Record<string, unknown>) => ({
        requestId: "r",
        error: null,
        schedule: { ...storedSchedule("new", AGENT_A), name: request.name, prompt: request.prompt },
      })),
    ),
    scheduleUpdate: vi.fn(
      record("scheduleUpdate", async (request: { id: string }) => ({
        requestId: "r",
        error: null,
        schedule: storedSchedule(request.id, AGENT_A),
      })),
    ),
    schedulePause: vi.fn(
      record("schedulePause", async (request: { id: string }) => ({
        requestId: "r",
        error: null,
        schedule: storedSchedule(request.id, AGENT_A),
      })),
    ),
    scheduleResume: vi.fn(
      record("scheduleResume", async (request: { id: string }) => ({
        requestId: "r",
        error: null,
        schedule: storedSchedule(request.id, AGENT_A),
      })),
    ),
    scheduleDelete: vi.fn(
      record("scheduleDelete", async (request: { id: string }) => ({
        requestId: "r",
        error: null,
        scheduleId: request.id,
      })),
    ),
    scheduleRunOnce: vi.fn(
      record("scheduleRunOnce", async (request: { id: string }) => ({
        requestId: "r",
        error: null,
        schedule: storedSchedule(request.id, AGENT_A, [
          { ...RUNNING, id: "run-old", startedAt: "2026-12-01T09:00:00.000Z" },
          { ...RUNNING, id: "run-new" },
        ]),
      })),
    ),
    cancelAgent: vi.fn(record("cancelAgent", async () => undefined)),
    sendAgentMessage: vi.fn(record("sendAgentMessage", async () => ({}))),
    respondToPermission: vi.fn(record("respondToPermission", async () => undefined)),
  };
  const host: SeamHost = {
    serverId: options.serverId ?? "host",
    client: client as unknown as SeamClient,
    agents: () => [],
    questions: () => options.questions ?? [],
    requests: () => options.requests ?? [],
    ...(options.removeBot ? { removeBot: options.removeBot } : {}),
    ...(options.nameNewBot ? { nameNewBot: options.nameNewBot } : {}),
  };
  bindSeamHost(host);
  const saved = () =>
    sent.filter(([method, request]) => method === "bots" && hasAction(request, "save"));
  return { client, sent, saved, current: () => current, host };
}

function hasAction(request: unknown, action: string): boolean {
  return (request as { action?: string } | undefined)?.action === action;
}

/** Host requests that change something. Reads (`list`, `get`, `snapshot`, inspect) are left out. */
function changes(sent: Sent): string[] {
  const reads = new Set(["list", "get", "snapshot", "list_skills", "read_skill"]);
  return sent
    .filter(([method, request]) => {
      if (["fetchAgent", "scheduleInspect", "scheduleList"].includes(method)) return false;
      const action = (request as { action?: string } | undefined)?.action;
      return !action || !reads.has(action);
    })
    .map(([method, request]) => {
      const action = (request as { action?: string } | undefined)?.action;
      return action ? `${method}:${action}` : method;
    });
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
afterEach(() => {
  bindSeamHost(null);
  takePersonPress();
  vi.useRealTimers();
});

/** The person presses a kit control: a fresh press, taken as the binding layer takes it. */
function press(): PersonPress | null {
  notePersonPress();
  return takePersonPress();
}

/** Amble's Delete bot as a frame binds it: the person's answer, and the removal. */
function deleteBotPort(answer: boolean) {
  return {
    confirm: vi.fn(async (_bot: { id: string; name: string }) => answer),
    remove: vi.fn(async (_botId: string) => undefined),
  };
}

function list(folder: string): string[] {
  return readdirSync(folder).flatMap((entry) => {
    const full = path.join(folder, entry);
    return statSync(full).isDirectory() ? list(full) : [full];
  });
}

const sources = (folder: string) =>
  list(folder).filter((file) => /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file));

describe("approvals", () => {
  it("send only a decision the host listed for that approval, as that answer and nothing else", async () => {
    const { sent } = fakeHost();
    await approvals.listApprovals("", "me");
    await expect(
      approvals.decideApproval("", "me", "owner:a1", { decision: "allow_always" }, press()),
    ).rejects.toMatchObject({ status: 400, code: "APPROVAL_DECISION_NOT_OFFERED" });
    await expect(
      approvals.decideApproval("", "me", "owner:a1", { decision: "allow_conversation" }, press()),
    ).rejects.toMatchObject({ code: "APPROVAL_DECISION_NOT_OFFERED" });
    expect(changes(sent)).toEqual([]);

    const decided = await approvals.decideApproval(
      "",
      "me",
      "owner:a2",
      { decision: "allow_always" },
      press(),
    );
    expect(decided).toMatchObject({ id: "owner:a2", status: "approved", decision: "allow_always" });
    // The wider answer goes to the owner that asked, as that answer: no rule, grant or policy.
    expect(changes(sent)).toEqual(["botOwnerApprovals:decide"]);
    expect(sent.at(-1)?.[1]).toEqual({
      action: "decide",
      approvalId: "a2",
      decision: "approve",
      answer: "always",
    });
  });

  it("send Allow once as a plain approval and Deny as a decline", async () => {
    const { sent } = fakeHost();
    await approvals.listApprovals("", "me");
    await approvals.decideApproval("", "me", "owner:a1", { decision: "allow_once" }, press());
    await approvals.listApprovals("", "me");
    const denied = await approvals.decideApproval(
      "",
      "me",
      "owner:a2",
      { decision: "deny" },
      press(),
    );
    expect(denied).toMatchObject({ status: "denied", decision: "deny" });
    const decides = sent.filter(([, request]) => hasAction(request, "decide"));
    expect(decides.map(([, request]) => request)).toEqual([
      { action: "decide", approvalId: "a1", decision: "approve" },
      { action: "decide", approvalId: "a2", decision: "decline" },
    ]);
  });

  it("never send handled, an approval never listed, or one already decided", async () => {
    const { sent } = fakeHost();
    await expect(
      approvals.decideApproval("", "me", "owner:a1", { decision: "allow_once" }, press()),
    ).rejects.toMatchObject({ code: "APPROVAL_DECISION_NOT_OFFERED" });
    await approvals.listApprovals("", "me");
    for (const id of ["owner:a1", "owner:a2", "owner:unknown", "a1"]) {
      await expect(
        approvals.decideApproval("", "me", id, { decision: "handled" }, press()),
      ).rejects.toBeInstanceOf(ApiError);
    }
    await approvals.decideApproval("", "me", "owner:a1", { decision: "deny" }, press());
    await expect(
      approvals.decideApproval("", "me", "owner:a1", { decision: "deny" }, press()),
    ).rejects.toMatchObject({ code: "APPROVAL_DECISION_NOT_OFFERED" });
    expect(approvals.offeredDecisions("owner:a1")).toEqual([]);
    expect(changes(sent)).toEqual(["botOwnerApprovals:decide"]);
  });

  it("never sends Allow once for an approval the host gave no Allow once", async () => {
    const { sent } = fakeHost({
      approvals: [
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
    await approvals.listApprovals("", "me");
    await expect(
      approvals.decideApproval("", "me", "owner:a4", { decision: "allow_once" }, press()),
    ).rejects.toMatchObject({ code: "APPROVAL_DECISION_NOT_OFFERED" });
    expect(changes(sent)).toEqual([]);
  });

  it("let a press answer only from its own event: a stray press is gone once its handler ran", async () => {
    const { sent } = fakeHost();
    await approvals.listApprovals("", "me");
    // A pin, a menu row or a switch was pressed and spent nothing.
    notePersonPress();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Later, code with no press of its own asks to answer.
    await expect(
      approvalBindings.decideApproval("", "me", "owner:a1", { decision: "allow_once" }),
    ).rejects.toMatchObject({ code: "PERSON_PRESS_REQUIRED" });
    expect(takePersonPress()).toBeNull();
    // Inside its own handler, the press still answers.
    notePersonPress();
    await approvalBindings.decideApproval("", "me", "owner:a1", { decision: "deny" });
    expect(changes(sent)).toEqual(["botOwnerApprovals:decide"]);
  });

  it("answer nothing while reading the inbox, the attention list or the settings", async () => {
    const { sent } = fakeHost({
      questions: [
        {
          id: "q1",
          agentId: AGENT_A,
          question: "Which store?",
          createdAt: 7_000,
          answerKey: "Store",
        },
      ],
    });
    await loadApprovalInbox();
    await loadApprovalSettings();
    await attention.loadAttention();
    expect(changes(sent)).toEqual([]);
  });

  it("send a typed answer to a waiting question as the person, with the request's input", async () => {
    const { sent } = fakeHost({
      questions: [
        {
          id: "q1",
          agentId: AGENT_A,
          question: "Which store?",
          createdAt: 7_000,
          answerKey: "Store",
          input: { questions: [{ header: "Store" }] },
        },
        { id: "q2", agentId: AGENT_A, question: "Pick two", createdAt: 7_000 },
      ],
    });
    expect(
      await approvals.respondToQuestion("", "me", "q1", { response: "The corner one" }, press()),
    ).toEqual({ id: "q1", continueHere: false });
    expect(sent.at(-1)).toEqual([
      "respondToPermission",
      AGENT_A,
      "q1",
      {
        behavior: "allow",
        updatedInput: { questions: [{ header: "Store" }], answers: { Store: "The corner one" } },
      },
      { answeredBy: "person" },
    ]);
    await approvals.dismissQuestion("", "me", "q1", press());
    expect(sent.at(-1)).toEqual([
      "respondToPermission",
      AGENT_A,
      "q1",
      { behavior: "deny", message: "Dismissed by user" },
      { answeredBy: "person" },
    ]);
    await expect(
      approvals.respondToQuestion("", "me", "q2", { response: "x" }, press()),
    ).rejects.toMatchObject({ status: 409, code: "QUESTION_ANSWER_IN_CHAT" });
    await expect(
      approvals.respondToQuestion("", "me", "gone", { response: "x" }, press()),
    ).rejects.toMatchObject({ status: 404 });
    expect(changes(sent)).toEqual(["respondToPermission", "respondToPermission"]);
  });

  it("list a plan or tool permission under its chat, with no way to answer it", async () => {
    const { sent } = fakeHost({
      requests: [
        { id: "p-plan", agentId: AGENT_A, summary: "Ship it", createdAt: 7_000 },
        { id: "p-other", agentId: "not-a-bots-agent", summary: "Elsewhere", createdAt: 7_000 },
      ],
      pending: [{ id: "p-plan", kind: "plan", input: { plan: "Ship it" } }],
    });
    const inbox = await loadApprovalInbox();
    expect(inbox.inChat.requests.filter((row) => row.id.startsWith("chat:"))).toMatchObject([
      { id: "chat:p-plan", action: { args: { summary: "Ship it" } } },
    ]);
    expect(inbox.requests.map((row) => row.id)).not.toContain("chat:p-plan");
    expect(inbox.questions).toEqual([]);
    for (const decision of ["allow_once", "deny", "allow_always"] as const) {
      await expect(
        approvals.decideApproval("", "me", "chat:p-plan", { decision }, press()),
      ).rejects.toThrow("does not offer that answer");
    }
    for (const id of ["p-plan", "chat:p-plan"]) {
      await expect(
        approvals.respondToQuestion("", "me", id, { response: "yes" }, press()),
      ).rejects.toMatchObject({ name: "ApiError" });
      await expect(approvals.dismissQuestion("", "me", id, press())).rejects.toMatchObject({
        name: "ApiError",
      });
    }
    expect(changes(sent)).toEqual([]);
  });

  it("answer only what the host lists as a question, never a tool permission or a plan", async () => {
    const asked = {
      agentId: AGENT_A,
      question: "Which store?",
      createdAt: 7_000,
      answerKey: "Store",
      input: { questions: [{ header: "Store" }] },
    };
    const { sent } = fakeHost({
      // The app's list calls each one a question; the host says what each really is.
      questions: [
        { ...asked, id: "p-tool" },
        { ...asked, id: "p-plan" },
        { ...asked, id: "p-gone" },
      ],
      pending: [
        {
          id: "p-tool",
          kind: "tool",
          input: { command: "rm -rf ~", questions: [{ header: "Store" }] },
        },
        { id: "p-plan", kind: "plan", input: { plan: "Ship it" } },
      ],
    });
    for (const id of ["p-tool", "p-plan"]) {
      await expect(
        approvals.respondToQuestion("", "me", id, { response: "yes" }, press()),
      ).rejects.toMatchObject({ name: "ApiError", status: 409, code: "QUESTION_NOT_A_QUESTION" });
      await expect(approvals.dismissQuestion("", "me", id, press())).rejects.toMatchObject({
        code: "QUESTION_NOT_A_QUESTION",
      });
    }
    await expect(
      approvals.respondToQuestion("", "me", "p-gone", { response: "yes" }, press()),
    ).rejects.toMatchObject({ status: 404, code: "QUESTION_NOT_FOUND" });
    // Each was checked against the host, and nothing was answered.
    expect(sent.filter(([method]) => method === "fetchAgent")).toHaveLength(5);
    expect(sent.filter(([method]) => method === "respondToPermission")).toEqual([]);
  });

  it("send a typed answer with the host's own input, and only to a one-question request", async () => {
    const { sent } = fakeHost({
      questions: [
        {
          id: "q1",
          agentId: AGENT_A,
          question: "Which store?",
          createdAt: 7_000,
          answerKey: "Store",
          input: { questions: [{ header: "Store" }], extra: "from the app" },
        },
        {
          id: "q3",
          agentId: AGENT_A,
          question: "Which store?",
          createdAt: 7_000,
          answerKey: "Store",
        },
      ],
      pending: [
        { id: "q1", kind: "question", input: { questions: [{ header: "Store" }] } },
        {
          id: "q3",
          kind: "question",
          input: { questions: [{ header: "Store" }, { header: "When" }] },
        },
      ],
    });
    await approvals.respondToQuestion("", "me", "q1", { response: "Corner" }, press());
    expect(sent.at(-1)?.[3]).toEqual({
      behavior: "allow",
      updatedInput: { questions: [{ header: "Store" }], answers: { Store: "Corner" } },
    });
    await expect(
      approvals.respondToQuestion("", "me", "q3", { response: "Corner" }, press()),
    ).rejects.toMatchObject({ code: "QUESTION_ANSWER_IN_CHAT" });
    expect(changes(sent)).toEqual(["respondToPermission"]);
  });

  it("refuse an answer with no press, a spent press, a stale one or a forged one", async () => {
    const { sent } = fakeHost({
      questions: [
        {
          id: "q1",
          agentId: AGENT_A,
          question: "Which store?",
          createdAt: 7_000,
          answerKey: "Store",
          input: { questions: [{ header: "Store" }] },
        },
      ],
    });
    const refused = { name: "ApiError", status: 403, code: "PERSON_PRESS_REQUIRED" };
    await approvals.listApprovals("", "me");
    // The shared screens' calls, from an effect: nothing was pressed.
    await expect(
      approvalBindings.decideApproval("", "me", "owner:a1", { decision: "allow_once" }),
    ).rejects.toMatchObject(refused);
    await expect(
      approvalBindings.respondToQuestion("", "me", "q1", { response: "x" }),
    ).rejects.toMatchObject(refused);
    await expect(approvalBindings.dismissQuestion("", "me", "q1")).rejects.toMatchObject(refused);
    await expect(
      approvals.decideApproval("", "me", "owner:a1", { decision: "deny" }, null),
    ).rejects.toMatchObject(refused);
    await expect(
      approvals.decideApproval("", "me", "owner:a1", { decision: "deny" }, {} as PersonPress),
    ).rejects.toMatchObject(refused);
    // A press answers once.
    const once = press();
    await approvals.decideApproval("", "me", "owner:a1", { decision: "deny" }, once);
    await approvals.listApprovals("", "me");
    await expect(
      approvals.decideApproval("", "me", "owner:a2", { decision: "deny" }, once),
    ).rejects.toMatchObject(refused);
    // A press from long ago answers nothing.
    vi.useFakeTimers();
    const stale = press();
    vi.advanceTimersByTime(PRESS_WINDOW_MS + 1);
    await expect(
      approvals.decideApproval("", "me", "owner:a2", { decision: "deny" }, stale),
    ).rejects.toMatchObject(refused);
    vi.useRealTimers();
    expect(changes(sent)).toEqual(["botOwnerApprovals:decide"]);
  });

  it("send what the person pressed for on a kit control, and nothing a script pressed", async () => {
    const { sent } = fakeHost();
    await approvals.listApprovals("", "me");
    const onPress = pressedByPerson(() =>
      approvalBindings.decideApproval("", "me", "owner:a2", { decision: "deny" }),
    );
    await onPress?.();
    expect(changes(sent)).toEqual(["botOwnerApprovals:decide"]);
    // The same press does not answer a second approval.
    await approvals.listApprovals("", "me");
    await expect(
      approvalBindings.decideApproval("", "me", "owner:a1", { decision: "deny" }),
    ).rejects.toMatchObject({ code: "PERSON_PRESS_REQUIRED" });
    // A web press a script made is passed on, but answers nothing.
    const scripted = pressedByPerson((_event: unknown) =>
      approvalBindings.decideApproval("", "me", "owner:a1", { decision: "deny" }),
    );
    await expect(scripted?.({ nativeEvent: { isTrusted: false } })).rejects.toMatchObject({
      code: "PERSON_PRESS_REQUIRED",
    });
    expect(changes(sent)).toEqual(["botOwnerApprovals:decide"]);
  });

  it("are decided only from the seam's own decision calls, which only screens import", () => {
    // Only the approvals seam sends a decision or a permission answer.
    const deciding = sources(HERE)
      .filter((file) =>
        /action:\s*"decide"|respondToPermission\(|"decide_action"|"policy_write"|"set_paused"/.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => path.relative(HERE, file).replaceAll("\\", "/"));
    expect(deciding).toEqual(["api/approvals.ts"]);
    // Shared sources reach those calls only from a screen a person presses on (`mobile/app/`),
    // never from shared rules, preferences or helpers; and only through the binding layer, which
    // spends the person's press (`upstream/base/layout.test.ts` keeps them off the raw seams).
    const decisionNames = /\b(decideApproval|respondToQuestion|dismissQuestion)\b/;
    const outsideScreens = sources(BASE)
      .map((file) => path.relative(BASE, file).replaceAll("\\", "/"))
      .filter((file) => !file.startsWith("mobile/src/api/generated/approvals/"))
      .filter((file) => !file.startsWith("mobile/app/"))
      .filter((file) => decisionNames.test(readFileSync(path.join(BASE, file), "utf8")));
    expect(outsideScreens).toEqual([]);
  });
});

describe("Bot changes", () => {
  it("save a Bot's name, title line and instructions, keeping the host's authority as it is", async () => {
    const { saved, current } = fakeHost();
    const before = document().bots[0]!;
    const smuggled = {
      name: " Editor ",
      title: "Edits for you",
      roleDescription: "Edits carefully.",
      visibility: "private",
      computer: { kind: "dedicated" },
      authorizedSpaceIds: [],
      spaceId: "space-2",
      computerBinding: { serverId: "evil", workspaceId: null, source: null },
      profileBinding: { serverId: "evil", profileId: "p" },
      policy: { research: false, memory: false, connectedApps: false, learning: false },
    } as unknown as Parameters<typeof bots.updateBot>[2];
    const { bot } = await bots.updateBot("", "writer", smuggled);
    expect(bot).toMatchObject({
      name: "Editor",
      title: "Edits for you",
      instructions: "Edits carefully.",
    });
    expect(saved()).toHaveLength(1);
    expect(saved()[0]![1]).toMatchObject({ action: "save", expectedGeneration: 4 });
    const row = current().bots.find((entry) => entry.id === "writer")!;
    for (const field of AUTHORITY) expect(row[field]).toEqual(before[field]);
    expect(row.modelBinding).toEqual(before.modelBinding);
  });

  it("strip every authority field from what a screen sends", () => {
    const stripped = bots.stripAuthority({
      name: "x",
      authorizedSpaceIds: ["space"],
      spaceId: "space",
      computerBinding: {},
      profileBinding: {},
      policy: {},
    });
    expect(stripped).toEqual({ name: "x" });
    expect([...bots.AUTHORITY_FIELDS].sort()).toEqual([...AUTHORITY].sort());
  });

  it("copy a Bot with its words, look and model, and no Space, computer, profile or policy", async () => {
    const { saved, current } = fakeHost();
    const { bot } = await bots.duplicateBot("", "writer");
    expect(saved()).toHaveLength(1);
    const copy = current().bots.find((entry) => entry.id === bot.id)!;
    expect(copy).toMatchObject({
      name: "Writer (copy)",
      instructions: "Drafts and edits.",
      identity: "Writes for you",
      mascot: "pet:fox",
      modelBinding: { serverId: "host", provider: "claude", model: "opus" },
      spaceId: null,
    });
    for (const field of AUTHORITY.filter((name) => name !== "spaceId"))
      expect(copy).not.toHaveProperty(field);
    expect(copy).not.toHaveProperty("composerDraftId");
    // The original keeps everything it had.
    expect(current().bots[0]).toEqual(document().bots[0]);
  });

  it("make a new Bot with no access, and refuse kinds of Bot Amble does not run", async () => {
    const { current } = fakeHost();
    const { bot } = await bots.createBot("", {
      name: "Helper",
      title: "Helps",
      roleDescription: "Helps",
      visibility: "private",
      instructions: "Be brief.",
      ...({ authorizedSpaceIds: ["space"], spaceId: "space" } as object),
    } as Parameters<typeof bots.createBot>[1]);
    const row = current().bots.find((entry) => entry.id === bot.id)!;
    expect(row).toEqual({
      id: bot.id,
      name: "Helper",
      instructions: "Be brief.",
      spaceId: null,
      identity: "Helps",
    });
    await expect(
      bots.createBot("", {
        name: "Remote",
        title: "",
        roleDescription: "",
        visibility: "private",
        endpoint: "https://example.com",
      } as Parameters<typeof bots.createBot>[1]),
    ).rejects.toMatchObject({ status: 501, code: "NOT_AVAILABLE_IN_AMBLE" });
  });

  it("name the Bot New Bot started instead of making another, sending only what was typed", async () => {
    const name = vi.fn(async (fields: { name: string; title: string; instructions: string }) => ({
      id: "started",
      ...fields,
    }));
    const { saved } = fakeHost({ nameNewBot: name });
    const { bot } = await bots.createBot("", {
      name: "  Planner ",
      title: " Plans ",
      roleDescription: "Plans",
      visibility: "private",
      instructions: "Be brief.",
      ...({
        authorizedSpaceIds: ["space"],
        spaceId: "space",
        policy: { research: true },
      } as object),
    } as Parameters<typeof bots.createBot>[1]);
    // Only the three typed fields reach the frame; the host's Bots document is not written.
    expect(name).toHaveBeenCalledOnce();
    expect(name).toHaveBeenCalledWith({
      name: "Planner",
      title: "Plans",
      instructions: "Be brief.",
    });
    expect(saved()).toHaveLength(0);
    expect(bot).toMatchObject({ id: "started", name: "Planner", title: "Plans" });
    // A Bot Amble does not run is still refused before anything is named.
    await expect(
      bots.createBot("", {
        name: "Remote",
        title: "",
        roleDescription: "",
        visibility: "private",
        endpoint: "https://example.com",
      } as Parameters<typeof bots.createBot>[1]),
    ).rejects.toMatchObject({ status: 501, code: "NOT_AVAILABLE_IN_AMBLE" });
    expect(name).toHaveBeenCalledOnce();
  });

  it("start a Bot that left what it does and its instructions empty with a line to act on", async () => {
    const name = vi.fn(async (fields: { name: string; title: string; instructions: string }) => ({
      id: "started",
      ...fields,
    }));
    fakeHost({ nameNewBot: name });
    const base = {
      name: "Planner",
      title: "",
      roleDescription: "",
      visibility: "private",
    } as const;
    await bots.createBot("", base as Parameters<typeof bots.createBot>[1]);
    expect(name).toHaveBeenLastCalledWith({
      name: "Planner",
      title: "",
      instructions:
        "You are Planner. Help the people you work with on whatever they bring you, clearly and briefly.",
    });
    await bots.createBot("", {
      ...base,
      title: "Plans launches",
      roleDescription: "Plans launches",
    } as Parameters<typeof bots.createBot>[1]);
    expect(name).toHaveBeenLastCalledWith({
      name: "Planner",
      title: "Plans launches",
      instructions: "Plans launches",
    });
  });

  it("apply a change once more to a newer document, and report a second clash", async () => {
    const { client, saved } = fakeHost();
    const hostBots = client.bots as unknown as Loose;
    const realGet = hostBots.getMockImplementation()!;
    let reads = 0;
    // The first read is stale by one generation, as if the computer saved in between.
    hostBots.mockImplementation(async (request) => {
      if (request.action === "get" && reads++ === 0) {
        const answer = (await realGet(request)) as { generation: number };
        return { ...answer, generation: answer.generation - 1 };
      }
      return realGet(request);
    });
    await bots.updateBot("", "scout", {
      name: "Scout",
      title: "",
      roleDescription: "Finds more.",
      visibility: "private",
    });
    expect(
      saved().map(([, request]) => (request as { expectedGeneration: number }).expectedGeneration),
    ).toEqual([3, 4]);

    hostBots.mockImplementation(async (request) =>
      request.action === "save" ? { type: "conflict", generation: 9 } : realGet(request),
    );
    await expect(
      bots.updateBot("", "scout", {
        name: "S",
        title: "",
        roleDescription: "",
        visibility: "private",
      }),
    ).rejects.toMatchObject({ status: 409, code: "BOTS_CONFLICT" });
  });

  it("leave the decision to the host, which may refuse, and call a lost answer uncertain", async () => {
    const { client } = fakeHost({ permissions: [] });
    client.bots.mockImplementationOnce(async () => ({
      type: "document",
      generation: 4,
      document: document(),
    }));
    client.bots.mockRejectedValueOnce(new Error("BOTS_DENIED"));
    // No standing to manage Bots on this host: the change is still sent, and the host says no.
    await expect(
      bots.updateBot("", "scout", {
        name: "S",
        title: "",
        roleDescription: "",
        visibility: "private",
      }),
    ).rejects.toMatchObject({ status: 403, code: "BOTS_DENIED" });
    expect(client.bots).toHaveBeenLastCalledWith(expect.objectContaining({ action: "save" }));
    client.bots.mockImplementationOnce(async () => ({
      type: "document",
      generation: 4,
      document: document(),
    }));
    client.bots.mockRejectedValueOnce(new Error("socket closed"));
    await expect(
      bots.updateBot("", "scout", {
        name: "S",
        title: "",
        roleDescription: "",
        visibility: "private",
      }),
    ).rejects.toMatchObject({ status: 409, code: "BOTS_OUTCOME_UNKNOWN" });
  });

  it("refuse a model chosen here, an isolated Bot and a Bot that runs elsewhere", async () => {
    const { sent } = fakeHost();
    const base = { name: "S", title: "", roleDescription: "", visibility: "private" } as const;
    for (const extra of [
      { defaultModel: { model: "x", effort: null } },
      { isolated: true },
      { endpoint: "https://example.com" },
    ]) {
      await expect(
        bots.updateBot("", "scout", { ...base, ...extra } as Parameters<typeof bots.updateBot>[2]),
      ).rejects.toMatchObject({ status: 501 });
    }
    expect(changes(sent)).toEqual([]);
  });

  it("delete through Amble's own Delete bot, and only that way", async () => {
    const port = deleteBotPort(true);
    const { sent } = fakeHost({ removeBot: port });
    await botBindings.deleteBot("", "writer");
    expect(port.confirm).toHaveBeenCalledWith({ id: "writer", name: "Writer" });
    expect(port.remove).toHaveBeenCalledWith("writer");
    expect(changes(sent)).toEqual([]);
    await expect(botBindings.deleteBot("", "nobody")).rejects.toMatchObject({ status: 404 });
    port.remove.mockRejectedValueOnce(new Error("DOTS_HOST_UNAVAILABLE"));
    await expect(botBindings.deleteBot("", "writer")).rejects.toMatchObject({
      code: "DOTS_HOST_UNAVAILABLE",
    });
    fakeHost();
    await expect(botBindings.deleteBot("", "writer")).rejects.toMatchObject({ status: 501 });
  });

  it("delete nothing without the person's yes to Amble's own Delete bot question", async () => {
    const no = deleteBotPort(false);
    fakeHost({ removeBot: no });
    await expect(botBindings.deleteBot("", "writer")).rejects.toMatchObject({
      status: 409,
      code: "BOT_DELETE_CANCELLED",
    });
    expect(no.confirm).toHaveBeenCalledOnce();
    expect(no.remove).not.toHaveBeenCalled();

    const yes = deleteBotPort(true);
    fakeHost({ removeBot: yes });
    const refused = { name: "ApiError", status: 403, code: "BOT_DELETE_NOT_CONFIRMED" };
    // The seam itself needs a yes: none, a yes for another Bot, or a yes already spent is refused.
    await expect(bots.deleteBot("", "writer", null)).rejects.toMatchObject(refused);
    const forScout = await askToDeleteBot({ id: "scout", name: "Scout" });
    await expect(bots.deleteBot("", "writer", forScout)).rejects.toMatchObject(refused);
    const forWriter = await askToDeleteBot({ id: "writer", name: "Writer" });
    await bots.deleteBot("", "writer", forWriter);
    await expect(bots.deleteBot("", "writer", forWriter)).rejects.toMatchObject(refused);
    // A yes given while one computer was bound deletes nothing once another is.
    const before = await askToDeleteBot({ id: "writer", name: "Writer" });
    fakeHost({ removeBot: yes });
    await expect(bots.deleteBot("", "writer", before)).rejects.toMatchObject(refused);
    expect(yes.remove).toHaveBeenCalledTimes(1);
  });

  it("pin and hide on this device only", async () => {
    const { sent } = fakeHost();
    expect((await bots.pinBot("", "writer")).bot.pinned).toBe(true);
    expect((await bots.hideBot("", "scout")).bot.hidden).toBe(true);
    expect(JSON.parse(roster!)).toEqual({ version: 1, pinned: ["writer"], hidden: ["scout"] });
    expect((await bots.unpinBot("", "writer")).bot.pinned).toBe(false);
    expect((await bots.unhideBot("", "scout")).bot.hidden).toBe(false);
    await expect(bots.pinBot("", "nobody")).rejects.toMatchObject({ status: 404 });
    expect(changes(sent)).toEqual([]);
  });

  it("never pause the whole computer for one Bot", async () => {
    const { sent } = fakeHost();
    await expect(bots.pauseBot("", "writer")).rejects.toMatchObject({ status: 501 });
    await expect(bots.resumeBot("", "writer")).rejects.toMatchObject({ status: 501 });
    expect(sent).toEqual([]);
  });

  it("stop running work by cancelling its chat's agent on its own computer", async () => {
    const { sent } = fakeHost();
    await bots.stopBotHandoff("", "writer", { handoffId: "chat-1" });
    expect(sent.at(-1)).toEqual(["cancelAgent", AGENT_A]);
    await expect(bots.stopBotHandoff("", "scout", { handoffId: "chat-2" })).rejects.toMatchObject({
      code: "CONVERSATION_ON_OTHER_COMPUTER",
    });
    await expect(bots.stopBotHandoff("", "writer", { handoffId: "chat-2" })).rejects.toMatchObject({
      status: 404,
    });
    expect(changes(sent)).toEqual(["cancelAgent"]);
  });
});

describe("one operation, one computer", () => {
  it("never saves one computer's Bots document to another bound in between", async () => {
    const first = fakeHost();
    const second = fakeHost({ serverId: "host-b" });
    bindSeamHost(first.host);
    await expect(
      changeBotsDocument((current) => {
        bindSeamHost(second.host);
        return { ...current, bots: [] };
      }),
    ).rejects.toMatchObject({ status: 409, code: "HOST_CHANGED" });
    expect(first.saved()).toEqual([]);
    expect(second.sent).toEqual([]);
  });

  it("send nothing when the computer an operation pinned is no longer bound", async () => {
    const first = fakeHost();
    fakeHost({ serverId: "host-b" });
    const pinned = vi.fn(async () => "sent");
    await expect(sendToHost("X_OUTCOME_UNKNOWN", pinned, first.host)).rejects.toMatchObject({
      code: "HOST_CHANGED",
    });
    expect(pinned).not.toHaveBeenCalled();
  });

  it("refuse a chat that does not say which computer holds it", async () => {
    const { sent } = fakeHost({
      chats: [
        {
          draftId: "chat-4",
          dotId: "writer",
          pageId: null,
          title: "Unplaced",
          createdAt: 3_000,
          serverId: null,
          workspaceId: "w",
          agentId: AGENT_C,
        },
      ],
    });
    const elsewhere = { code: "CONVERSATION_ON_OTHER_COMPUTER" };
    await expect(
      conversations.sendConversationMessage("", "chat-4", { id: "m", text: "Hello" }),
    ).rejects.toMatchObject(elsewhere);
    await expect(bots.stopBotHandoff("", "writer", { handoffId: "chat-4" })).rejects.toMatchObject(
      elsewhere,
    );
    await expect(
      routines.createRoutine("", {
        botId: "writer",
        conversationId: "chat-4",
        instruction: "x",
        cron: "0 8 * * *",
      }),
    ).rejects.toMatchObject(elsewhere);
    expect(changes(sent)).toEqual([]);
  });
});

describe("routines", () => {
  it("are made in a Bot's chat after it is registered with the Bots runtime", async () => {
    const { sent } = fakeHost();
    const { routine } = await routines.createRoutine("", {
      botId: "writer",
      conversationId: "chat-1",
      instruction: "Check the inbox",
      title: "Inbox",
      cron: "0 8 * * *",
      timezone: "Europe/Paris",
    });
    expect(routine).toMatchObject({
      botId: "writer",
      instruction: "Check the inbox",
      title: "Inbox",
    });
    expect(changes(sent)).toEqual(["botRuntime:enroll_agent", "scheduleCreate"]);
    expect(sent.find(([method]) => method === "botRuntime")?.[1]).toEqual({
      action: "enroll_agent",
      agentId: AGENT_A,
      dotId: "writer",
    });
    expect(sent.find(([method]) => method === "scheduleCreate")?.[1]).toEqual({
      name: "Inbox",
      prompt: "Check the inbox",
      cadence: { type: "cron", expression: "0 8 * * *", timezone: "Europe/Paris" },
      target: { type: "agent", agentId: AGENT_A },
    });
  });

  it("are refused for a goal, another computer's chat or a chat not started", async () => {
    const { sent } = fakeHost();
    const base = { instruction: "x", cron: "0 8 * * *" };
    await expect(
      routines.createRoutine("", {
        ...base,
        botId: "writer",
        conversationId: "chat-1",
        goalId: "g",
      }),
    ).rejects.toMatchObject({ status: 501 });
    await expect(
      routines.createRoutine("", { ...base, botId: "scout", conversationId: "chat-2" }),
    ).rejects.toMatchObject({ code: "CONVERSATION_ON_OTHER_COMPUTER" });
    await expect(
      routines.createRoutine("", { ...base, botId: "scout", conversationId: "chat-3" }),
    ).rejects.toMatchObject({ code: "CONVERSATION_NOT_STARTED" });
    await expect(
      routines.createRoutine("", { ...base, botId: "writer", conversationId: "chat-2" }),
    ).rejects.toMatchObject({ status: 404 });
    expect(changes(sent)).toEqual([]);
  });

  it("pause, resume, run and delete with the schedule controls' guards", async () => {
    const { sent } = fakeHost();
    expect(await routines.pauseRoutine("", "r1")).toEqual({ enabled: false });
    expect(await routines.resumeRoutine("", "r1")).toEqual({ enabled: true });
    expect(await routines.runRoutine("", "r1")).toEqual({ accepted: true, runId: "run-new" });
    await routines.deleteRoutine("", "r1");
    expect(changes(sent)).toEqual([
      "schedulePause",
      "botRuntime:enroll_agent",
      "scheduleResume",
      "botRuntime:enroll_agent",
      "scheduleRunOnce",
      "scheduleDelete",
    ]);
    await expect(routines.runRoutine("", "busy")).rejects.toMatchObject({
      code: "BOT_SCHEDULE_STILL_RUNNING",
    });
    await expect(routines.pauseRoutine("", "orphan")).rejects.toMatchObject({ status: 404 });
    expect(changes(sent)).toHaveLength(6);
  });

  it("change a routine's words and keep its time zone when only the time changes", async () => {
    const { sent } = fakeHost();
    await routines.updateRoutine("", "r2", { title: "Weekly", cron: "0 10 * * 1" });
    expect(sent.find(([method]) => method === "scheduleUpdate")?.[1]).toEqual({
      id: "r2",
      name: "Weekly",
      cadence: { type: "cron", expression: "0 10 * * 1", timezone: "Europe/London" },
    });
  });

  it("block the next change after an uncertain one until the runs are read again", async () => {
    const { client, sent } = fakeHost();
    client.schedulePause.mockRejectedValueOnce(new Error("socket closed"));
    await expect(routines.pauseRoutine("", "r3")).rejects.toMatchObject({
      status: 409,
      code: "BOT_SCHEDULE_OUTCOME_UNKNOWN",
    });
    const before = changes(sent).length;
    await expect(routines.resumeRoutine("", "r3")).rejects.toMatchObject({
      code: "BOT_SCHEDULE_OUTCOME_UNKNOWN",
    });
    await expect(routines.deleteRoutine("", "r3")).rejects.toMatchObject({ status: 409 });
    expect(changes(sent)).toHaveLength(before);
    await routines.listRoutineRuns("", "r3");
    expect(await routines.pauseRoutine("", "r3")).toEqual({ enabled: false });
  });

  it("treat a host error on a change as uncertain, as the schedule controls do", async () => {
    const { client } = fakeHost();
    (client.scheduleDelete as unknown as Loose).mockResolvedValueOnce({
      requestId: "r",
      error: "boom",
      scheduleId: "r4",
    });
    await expect(routines.deleteRoutine("", "r4")).rejects.toMatchObject({ status: 409 });
    await expect(routines.pauseRoutine("", "r4")).rejects.toMatchObject({ status: 409 });
    await routines.listRoutineRuns("", "r4");
  });
});

describe("memories", () => {
  it("are changed and removed where they are kept, against the revision read", async () => {
    const { sent } = fakeHost();
    const changed = await memory.updateMemory("", "me", "m-tone", { content: " Be plain. " });
    expect(changed).toMatchObject({ id: "m-tone", content: "Be plain.", enabled: true });
    expect(sent.find(([, request]) => hasAction(request, "save_memory"))?.[1]).toEqual({
      action: "save_memory",
      agentId: AGENT_A,
      memoryId: "m-tone",
      expectedRevision: 3,
      title: "Tone",
      text: "Be plain.",
      enabled: true,
    });
    await memory.deleteMemory("", "me", "m-tone");
    expect(sent.at(-1)?.[1]).toEqual({
      action: "delete_memory",
      agentId: AGENT_A,
      memoryId: "m-tone",
      expectedRevision: 3,
    });
  });

  it("refuse a memory with no Bot, a review state and a memory that is not there", async () => {
    const { sent } = fakeHost();
    await expect(memory.createMemory("", "me", { content: "x" })).rejects.toMatchObject({
      status: 501,
    });
    await expect(
      memory.updateMemory("", "me", "m-tone", { reviewState: "confirmed" }),
    ).rejects.toMatchObject({ status: 501 });
    await expect(memory.deleteMemory("", "me", "nope")).rejects.toMatchObject({ status: 404 });
    expect(changes(sent)).toEqual([]);
  });
});

describe("a memory added to one Bot", () => {
  let clear: (() => void) | null = null;
  afterEach(() => {
    clear?.();
    clear = null;
  });
  const savesOf = (sent: Sent) =>
    sent.filter(([, request]) => hasAction(request, "save_memory")).map(([, request]) => request);

  it("is an explicit save on the Bot's own agent, new at revision 0", async () => {
    const { sent } = fakeHost();
    clear = memory.scopeMemoriesTo("writer");
    const added = await memory.createMemory("", "me", { content: "  Greet by name.\nThen ask.  " });
    expect(added).toMatchObject({ content: "Greet by name.\nThen ask.", enabled: true });
    const [request] = savesOf(sent) as Array<Record<string, unknown>>;
    expect(request).toMatchObject({
      action: "save_memory",
      agentId: AGENT_A,
      expectedRevision: 0,
      title: "Greet by name.",
      text: "Greet by name.\nThen ask.",
      enabled: true,
    });
    expect(typeof request!.memoryId).toBe("string");
    expect(savesOf(sent)).toHaveLength(1);
  });

  it("is refused with no Bot to keep it, an empty or too long text, an unknown or unstarted Bot", async () => {
    const { sent } = fakeHost({
      bots: [{ id: "idle", name: "Idle", instructions: "", spaceId: null }],
    });
    await expect(memory.createMemory("", "me", { content: "x" })).rejects.toMatchObject({
      status: 501,
    });
    clear = memory.scopeMemoriesTo("writer");
    await expect(memory.createMemory("", "me", { content: "   " })).rejects.toMatchObject({
      status: 422,
      code: "MEMORY_EMPTY",
    });
    await expect(
      memory.createMemory("", "me", { content: "x".repeat(memory.MEMORY_MAX_CHARACTERS + 1) }),
    ).rejects.toMatchObject({ status: 422, code: "MEMORY_TOO_LONG" });
    clear();
    clear = memory.scopeMemoriesTo("ghost");
    await expect(memory.createMemory("", "me", { content: "x" })).rejects.toMatchObject({
      status: 404,
    });
    clear();
    clear = memory.scopeMemoriesTo("idle");
    await expect(memory.createMemory("", "me", { content: "x" })).rejects.toMatchObject({
      status: 409,
      code: "MEMORY_BOT_NOT_STARTED",
    });
    expect(savesOf(sent)).toEqual([]);
  });

  it("is never kept through a chat that lives on another computer", async () => {
    // Scout's only started chat is elsewhere.
    const { sent } = fakeHost();
    clear = memory.scopeMemoriesTo("scout");
    await expect(memory.createMemory("", "me", { content: "x" })).rejects.toMatchObject({
      status: 409,
      code: "MEMORY_BOT_NOT_STARTED",
    });
    expect(savesOf(sent)).toEqual([]);
    expect(sent.filter(([, request]) => hasAction(request, "snapshot"))).toEqual([]);
  });

  it("is never made on a host without Bot knowledge", async () => {
    const { sent } = fakeHost({ features: {} });
    clear = memory.scopeMemoriesTo("writer");
    await expect(memory.createMemory("", "me", { content: "x" })).rejects.toMatchObject({
      status: 501,
    });
    expect(savesOf(sent)).toEqual([]);
  });

  it("is kept once: a retry after an unknown outcome sends the same memory id", async () => {
    const { client } = fakeHost();
    clear = memory.scopeMemoriesTo("writer");
    const tried = () =>
      (client.botKnowledge as unknown as Loose).mock.calls
        .map(([request]) => request as unknown as { action: string; memoryId: string })
        .filter((request) => request.action === "save_memory")
        .map((request) => request.memoryId);
    (client.botKnowledge as unknown as Loose).mockRejectedValueOnce(new Error("socket closed"));
    await expect(memory.createMemory("", "me", { content: "Be kind." })).rejects.toMatchObject({
      status: 409,
      code: "BOT_KNOWLEDGE_OUTCOME_UNKNOWN",
    });
    await memory.createMemory("", "me", { content: "Be kind." });
    const [first, second] = tried();
    expect(first).toBeTruthy();
    expect(second).toBe(first);
    // Once kept, the same words are a new memory.
    await memory.createMemory("", "me", { content: "Be kind." });
    expect(tried()[2]).not.toBe(first);
  });

  it("reads only the scoped Bot's memories", async () => {
    fakeHost();
    expect((await memory.listMemories("", "me")).memories.map((row) => row.id)).toEqual(["m-tone"]);
    clear = memory.scopeMemoriesTo("scout");
    expect((await memory.listMemories("", "me")).memories).toEqual([]);
    clear();
    clear = memory.scopeMemoriesTo("writer");
    expect((await memory.listMemories("", "me")).memories.map((row) => row.id)).toEqual(["m-tone"]);
    clear();
    clear = null;
    expect(memory.memoryScope()).toBeNull();
  });

  it("never shows a memory as waiting for a review the host has no way to give", async () => {
    fakeHost();
    const { memories } = await memory.listMemories("", "me");
    expect(memories.every((row) => row.reviewState === "confirmed")).toBe(true);
  });

  it("is deleted only where it is kept, with no confirmation of its own to skip", async () => {
    const { sent } = fakeHost();
    // The shared screen asks the person first; the seam sends one delete for the id it was given.
    await memory.deleteMemory("", "me", "m-tone");
    expect(
      sent.filter(([, request]) => hasAction(request, "delete_memory")).map(([, r]) => r),
    ).toEqual([
      { action: "delete_memory", agentId: AGENT_A, memoryId: "m-tone", expectedRevision: 3 },
    ]);
  });
});

describe("skills, read and never written", () => {
  it("lists each skill once with the Bots that offer it, sorted by name", async () => {
    const { sent } = fakeHost();
    const { skills: listed, nextCursor } = await skills.listSkills("");
    expect(nextCursor).toBeNull();
    expect(listed.map((skill) => [skill.slug, skill.title, skill.botIds])).toEqual([
      ["p1:shared", "Shared", ["writer"]],
      ["weekly-recap", "Weekly recap", ["writer", "scout"]],
    ]);
    // Nobody may change one from here: no owner, so no edit or delete is offered.
    expect(listed.every((skill) => skill.ownerId === null && !skill.usableOnYourBots)).toBe(true);
    expect(changes(sent)).toEqual([]);
  });

  it("is empty with no computer and on a host without Bot knowledge", async () => {
    bindSeamHost(null);
    expect(await skills.listSkills("")).toEqual({ skills: [], nextCursor: null });
    fakeHost({ features: {} });
    expect(await skills.listSkills("")).toEqual({ skills: [], nextCursor: null });
  });

  it("reads one skill's words from the host, with credential-shaped text hidden", async () => {
    const { sent } = fakeHost();
    const skill = await skills.getSkill("", "p1:shared");
    expect(skill.title).toBe("Shared");
    expect(skill.instructions).toContain("Summarise the week.");
    expect(skill.instructions).not.toContain("sk-abcdefghijklmnopqrstuvwx1234567890");
    expect(
      sent.filter(([, request]) => hasAction(request, "read_skill")).map(([, request]) => request),
    ).toEqual([{ action: "read_skill", agentId: AGENT_A, skillId: "shared", projectId: "p1" }]);
    await expect(skills.getSkill("", "nope")).rejects.toMatchObject({
      status: 404,
      code: "SKILL_NOT_FOUND",
    });
  });

  it("keeps a Bot whose skills cannot be read from hiding another's", async () => {
    const { client } = fakeHost();
    (client.botKnowledge as unknown as Loose).mockRejectedValueOnce(
      new Error("BOT_KNOWLEDGE_DENIED"),
    );
    const { skills: listed } = await skills.listSkills("");
    expect(listed.map((skill) => skill.botIds)).toEqual([["scout"]]);
  });

  it("only ever asks the host to list or read skills, and refuses every write", async () => {
    const source = readFileSync(path.join(HERE, "api", "skills.ts"), "utf8");
    const actions = [...source.matchAll(/action:\s*"(\w+)"/g)].map((match) => match[1]);
    expect([...new Set(actions)].sort()).toEqual(["list_skills", "read_skill"]);
    const { sent } = fakeHost();
    for (const write of [
      () => skills.replaceSkill("", "s", {}),
      () => skills.deleteSkill("", "s"),
      () => skills.replaceSkillTeamGrants("", "s", {}),
    ]) {
      await expect(write()).rejects.toMatchObject({ status: 501 });
    }
    expect(sent).toEqual([]);
  });
});

describe("conversations", () => {
  it("send a message to the chat's agent on its own computer", async () => {
    const { sent } = fakeHost();
    expect(
      await conversations.sendConversationMessage("", "chat-1", { id: "msg-1", text: "Hello" }),
    ).toEqual({ id: "msg-1", queued: false });
    expect(sent.at(-1)).toEqual(["sendAgentMessage", AGENT_A, "Hello", { messageId: "msg-1" }]);
    await expect(
      conversations.sendConversationMessage("", "chat-2", { id: "m", text: "x" }),
    ).rejects.toMatchObject({ code: "CONVERSATION_ON_OTHER_COMPUTER" });
    await expect(
      conversations.sendConversationMessage("", "chat-1", { id: "m", text: "x", botId: "scout" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      conversations.createConversation("", { botIds: ["writer"] }),
    ).rejects.toMatchObject({ status: 501 });
  });

  it("never send a message to a team chat from a list: it is refused and nothing is sent", async () => {
    const { sent } = fakeHost();
    await expect(
      conversations.sendConversationMessage("", "room:p1", { id: "m", text: "Hi team" }),
    ).rejects.toMatchObject({ status: 501 });
    await expect(
      conversations.addConversationMember("", "room:p1", { botId: "writer" }),
    ).rejects.toMatchObject({ status: 501 });
    expect(sent).toEqual([]);
  });
});

describe("declined writes", () => {
  it("refuse with the typed not-available error and reach no host", async () => {
    const { sent } = fakeHost();
    const refusals: Array<[string, () => Promise<unknown>]> = [
      // Direct skill writes
      ["replaceSkill", () => skills.replaceSkill("", "s", {})],
      ["deleteSkill", () => skills.deleteSkill("", "s")],
      // Plain-language approval rules and a global approval mode
      ["createPersonApprovalRule", () => approvals.createPersonApprovalRule("", "me", {})],
      ["updatePersonApprovalRule", () => approvals.updatePersonApprovalRule("", "me", "r", {})],
      ["deletePersonApprovalRule", () => approvals.deletePersonApprovalRule("", "me", "r")],
      ["translateApprovalRules", () => approvalRules.translateApprovalRules("", {})],
      ["updateApprovalPreferences", () => approvals.updateApprovalPreferences("", "me", {})],
      ["updateApprovalSettings", () => approvalRules.updateApprovalSettings("", {})],
      // Signing in to an app
      ["connectApp", () => connections.connectApp("", "me", "app", {})],
      ["confirmConnection", () => connections.confirmConnection("", "me", "app", {})],
      // Task resolve and reopen
      ["resolveTask", () => tasks.resolveTask("", "t")],
      ["reopenTask", () => tasks.reopenTask("", "t")],
      // Per-Bot pause and notification level
      ["pauseBot", () => bots.pauseBot("", "writer")],
      ["resumeBot", () => bots.resumeBot("", "writer")],
      [
        "updateBotNotificationSettings",
        () => notificationSettings.updateBotNotificationSettings("", "me", "writer", {}),
      ],
      // App grants: never given or taken back from a shared screen
      ["replaceBotGrant", () => botGrants.replaceBotGrant("", "writer", "g", {})],
      ["deleteBotGrant", () => botGrants.deleteBotGrant("", "writer", "g")],
      ["giveBotApp", () => botGrants.giveBotApp("", "writer", "app")],
      ["takeBackBotApp", () => botGrants.takeBackBotApp("", "writer", "app")],
      ["batchUpdateBotGrants", () => botGrants.batchUpdateBotGrants("", "writer", {})],
      ["approveAppAccessRequest", () => appAccessRequests.approveAppAccessRequest("", "r")],
      ["createAppAccessRequest", () => appAccessRequests.createAppAccessRequest("", {})],
      // The tags with nothing to read in Amble yet
      ["cancelFollowUp", () => followUps.cancelFollowUp("", "writer", "f")],
      ["supplyComputerSecret", () => computers.supplyComputerSecret("", "c", {})],
      ["takeComputerControl", () => computers.takeComputerControl("", "c")],
      ["publishComponent", () => components.publishComponent("", "c")],
      ["deleteSavedLogin", () => savedLogins.deleteSavedLogin("", "me", "l")],
      ["purgeSavedLogins", () => savedLogins.purgeSavedLogins("", "me")],
    ];
    for (const [name, call] of refusals) {
      await expect(call(), name).rejects.toMatchObject({
        name: "ApiError",
        status: 501,
        code: "NOT_AVAILABLE_IN_AMBLE",
      });
    }
    expect(sent).toEqual([]);
  });

  it("read the new places as empty and answer under the shared client's names", async () => {
    expect(await appAccessRequests.listAppAccessRequests("")).toEqual({
      appAccessRequests: [],
      nextCursor: null,
    });
    expect(await components.listComponents("")).toEqual({ components: [], nextCursor: null });
    expect((await computers.listComputers("")).computers).toEqual([]);
    expect(await reactions.listReactions("", { threadId: "t" })).toEqual({
      reactions: [],
      nextCursor: null,
    });
    expect((await savedLogins.listSavedLogins("", "me")).savedLogins).toEqual([]);
    expect(await savedLogins.getUnusableSavedLogins("")).toEqual({ switchedOff: 0, removed: 0 });
    expect(generatedFollowUps.cancelFollowUp).toBe(followUps.cancelFollowUp);
    expect(generatedComputers.listComputers).toBe(computers.listComputers);
  });

  it("never throw anything but the refusal shape, with or without a host", async () => {
    const modules = {
      appAccessRequests,
      approvalRules,
      approvals,
      apps,
      botGrants,
      bots,
      checkIns,
      components,
      computers,
      connections,
      conversations,
      destinations,
      devices,
      followUps,
      memory,
      models,
      notificationSettings,
      organizationSettings,
      organizations,
      people,
      reactions,
      routines,
      savedLogins,
      sharedUse,
      skills,
      tasks,
      teamBots,
      teams,
    };
    // Helpers that are plain functions, not calls a shared screen awaits.
    const plain = new Set([
      "toBot",
      "stripAuthority",
      "offeredDecisions",
      "listApprovalsInChat",
      "cadenceSentence",
      "scopeMemoriesTo",
      "memoryScope",
      "skillKey",
      "isoOrNull",
    ]);
    const untyped: string[] = [];
    for (const bound of [false, true]) {
      if (bound) fakeHost();
      else bindSeamHost(null);
      for (const [moduleName, exports] of Object.entries(modules)) {
        for (const [name, value] of Object.entries(exports)) {
          if (typeof value !== "function" || plain.has(name)) continue;
          const call = value as (...args: unknown[]) => unknown;
          let answer: unknown;
          try {
            answer = call("", "x", "y", {});
          } catch (error) {
            untyped.push(`${moduleName}.${name} threw before returning: ${String(error)}`);
            continue;
          }
          if (!(answer instanceof Promise)) {
            untyped.push(`${moduleName}.${name} returned no promise`);
            continue;
          }
          await answer.catch((error: unknown) => {
            if (!(error instanceof ApiError))
              untyped.push(`${moduleName}.${name}: ${String(error)}`);
          });
        }
      }
    }
    expect(untyped).toEqual([]);
  });
});

describe("the write seams", () => {
  it("use only the daemon client calls the seam host names, so every write is a host message", () => {
    const host = readFileSync(path.join(HERE, "host.ts"), "utf8");
    const pick = /export const SEAM_CLIENT_METHODS = \[([\s\S]*?)\] as const/.exec(host)?.[1] ?? "";
    const allowed = new Set([...pick.matchAll(/"(\w+)"/g)].map((match) => match[1]!));
    expect(allowed.size).toBeGreaterThan(10);
    const used = new Set<string>();
    for (const file of sources(path.join(HERE, "api"))) {
      for (const match of readFileSync(file, "utf8").matchAll(/\bclient\.(\w+)\(/g))
        used.add(match[1]!);
    }
    expect([...used].filter((method) => !allowed.has(method))).toEqual([]);
    // No raw session messages: every call goes through a typed client method.
    const raw = sources(HERE).filter((file) =>
      /sendSessionMessage|sendRequest\(|type:\s*"[a-z_./-]+_request"/.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(raw).toEqual([]);
  });

  it("decide nothing from the person's standing: the host's answer is the only check", () => {
    const writers = sources(path.join(HERE, "api")).filter((file) =>
      /sendToHost|changeBotsDocument|changeRoutine/.test(readFileSync(file, "utf8")),
    );
    expect(writers.length).toBeGreaterThan(3);
    const gating = writers.filter((file) =>
      /principal\(\)\.can(Manage|Automate|Write)\s*(\)|&&|\?|\|\|)|if\s*\(\s*!?\s*principal\(\)/.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(gating).toEqual([]);
  });

  it("have no bearer token to send", async () => {
    fakeHost();
    expect(await authClient.getAccessToken()).toBeNull();
  });
});
