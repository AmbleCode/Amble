// The routines list as one list: schedules, check-ins, responsibilities and tracked pages read from
// their own owners, shown in one order, with secret-looking text hidden, Run on named only where the
// computer offers it, and every change still made by the owner that already guards it.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uncertainSchedules } from "../utility-pages/schedule-uncertainty";
import * as bindings from "./bindings/routines";
import * as routines from "./api/routines";
import { bindSeamHost, type SeamClient, type SeamHost } from "./host";
import { mergeRoutineRows, ROUTINE_CHANGED_ELSEWHERE, routineOwnerOf } from "./routine-rows";
import { setKeyStoreForTests } from "./storage";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENT = "11111111-1111-4111-8111-111111111111";
const OTHER_AGENT = "22222222-2222-4222-8222-222222222222";
const SECRET = "hunter2-fixture";

function chat(draftId: string, dotId: string, agentId: string) {
  return {
    draftId,
    dotId,
    pageId: null,
    title: `${dotId} chat`,
    createdAt: 1_000,
    serverId: "host",
    workspaceId: "w",
    agentId,
  };
}

const DOCUMENT = {
  version: 1 as const,
  bots: [
    { id: "writer", name: "Writer", instructions: "Writes.", spaceId: null },
    { id: "scout", name: "Scout", instructions: "Finds.", spaceId: null },
  ],
  spaces: [],
  projects: [],
  chats: [chat("chat-1", "writer", AGENT), chat("chat-2", "scout", OTHER_AGENT)],
};

function schedule(id: string, patch: Record<string, unknown> = {}) {
  return {
    id,
    name: `Routine ${id}`,
    prompt: "Sum up the week",
    cadence: { type: "cron" as const, expression: "0 9 * * 1", timezone: "Europe/London" },
    target: { type: "agent" as const, agentId: AGENT },
    status: "active" as const,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    nextRunAt: "2026-12-07T09:00:00.000Z",
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
    runs: [],
    ...patch,
  };
}

function record(id: string, patch: Record<string, unknown> = {}) {
  return {
    id,
    target: { dotId: "writer", serverId: "host", workspaceId: "w", agentId: AGENT },
    name: "Watch the launch",
    objective: "See that the launch note ships",
    scheduleId: "wake-1",
    status: "waiting",
    desiredState: "active",
    nextWakeAt: "2026-12-08T09:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    ...patch,
  };
}

function tracking(id: string, patch: Record<string, unknown> = {}) {
  return {
    id,
    botId: AGENT,
    title: "Pricing page",
    url: "https://example.com/pricing",
    intervalMinutes: 120,
    status: "active",
    createdAt: 1_764_000_000_000,
    nextCheckAt: 1_764_100_000_000,
    ...patch,
  };
}

interface Options {
  features?: Record<string, boolean>;
  schedules?: ReturnType<typeof schedule>[];
  controls?: unknown[];
  records?: ReturnType<typeof record>[];
  trackings?: ReturnType<typeof tracking>[];
  confirmRoutineRun?: SeamHost["confirmRoutineRun"];
}

function fakeHost(options: Options = {}) {
  const sent: Array<[string, unknown]> = [];
  const call =
    <R>(method: string, answer: (request: never) => R) =>
    (request: never) => {
      sent.push([method, request]);
      return Promise.resolve(answer(request));
    };
  const schedules = options.schedules ?? [schedule("r1")];
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: ["daemon.manage"],
      features: { botRuntime: true, ...options.features },
    }),
    fetchAgent: vi.fn(
      call("fetchAgent", () => ({
        agent: { id: AGENT, workspaceId: "w", archivedAt: null, pendingPermissions: [] },
      })),
    ),
    bots: vi.fn(call("bots", () => ({ type: "document", generation: 1, document: DOCUMENT }))),
    botRuntime: vi.fn(call("botRuntime", () => ({ durability: "confirmed", enrollment: null }))),
    botResponsibilities: vi.fn(
      call(
        "botResponsibilities",
        (request: { action: string; recordId?: string; target: { agentId: string } }) => {
          // Each chat's owner answers only for its own agent.
          const mine = (entry: { target: { agentId: string } }) =>
            entry.target.agentId === request.target.agentId;
          if (request.action === "control_snapshot") {
            return {
              type: "controls",
              controls: (
                options.controls ??
                (options.records ?? []).map((entry) => ({
                  id: entry.id,
                  target: entry.target,
                  revision: 1,
                  status: entry.status,
                  desiredState: entry.desiredState,
                  code: null,
                }))
              ).filter((entry) => mine(entry as { target: { agentId: string } })),
              nextRequestId: "1",
            };
          }
          return {
            type: "snapshot",
            records: (options.records ?? []).filter(
              (entry) => entry.id === request.recordId && mine(entry),
            ),
            nextRequestId: "2",
          };
        },
      ),
    ),
    botTracking: vi.fn(
      call("botTracking", () => ({ type: "list", trackings: options.trackings ?? [] })),
    ),
    scheduleList: vi.fn(call("scheduleList", () => ({ requestId: "r", error: null, schedules }))),
    scheduleInspect: vi.fn(
      call("scheduleInspect", (request: { id: string }) => ({
        requestId: "r",
        error: null,
        schedule: schedules.find((entry) => entry.id === request.id) ?? schedule(request.id),
      })),
    ),
    schedulePause: vi.fn(
      call("schedulePause", (request: { id: string }) => ({
        requestId: "r",
        error: null,
        schedule: schedule(request.id),
      })),
    ),
    scheduleResume: vi.fn(
      call("scheduleResume", (request: { id: string }) => ({
        requestId: "r",
        error: null,
        schedule: schedule(request.id),
      })),
    ),
    scheduleDelete: vi.fn(
      call("scheduleDelete", (request: { id: string }) => ({
        requestId: "r",
        error: null,
        scheduleId: request.id,
      })),
    ),
    scheduleRunOnce: vi.fn(
      call("scheduleRunOnce", (request: { id: string }) => ({
        requestId: "r",
        error: null,
        schedule: schedule(request.id, {
          runs: [
            {
              id: "run-new",
              scheduledFor: "x",
              startedAt: "2026-12-03T09:00:00.000Z",
              endedAt: null,
              status: "running",
              agentId: AGENT,
              output: null,
              error: null,
            },
          ],
        }),
      })),
    ),
    scheduleUpdate: vi.fn(call("scheduleUpdate", () => ({ requestId: "r", error: null }))),
    scheduleCreate: vi.fn(call("scheduleCreate", () => ({ requestId: "r", error: null }))),
  };
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    ...(options.confirmRoutineRun ? { confirmRoutineRun: options.confirmRoutineRun } : {}),
  });
  return { client, sent };
}

/** Requests that change something on the host: schedule writes and enrolments. */
function writes(sent: Array<[string, unknown]>): string[] {
  return sent
    .map(([method]) => method)
    .filter(
      (method) =>
        /^schedule(Pause|Resume|Delete|RunOnce|Update|Create)$/.test(method) ||
        method === "botRuntime",
    );
}

beforeEach(() => {
  setKeyStoreForTests({ getItem: async () => null, setItem: async () => undefined });
});
afterEach(() => {
  bindSeamHost(null);
});

const ALL = { botResponsibilities: true, botTracking: true, botRunTarget: true };

describe("the routines list", () => {
  it("shows schedules, check-ins, responsibilities and tracked pages as one list in one order", async () => {
    fakeHost({
      features: ALL,
      schedules: [
        schedule("paused-one", { status: "paused" }),
        schedule("check-in-1", { name: "Check-in: Prices" }),
        schedule("r1"),
        schedule("wake-1", { name: "Responsibility wake" }),
      ],
      records: [record("resp-1")],
      trackings: [tracking("t-1"), tracking("t-2", { status: "paused", title: "Docs" })],
    });
    const { routines: rows } = await routines.listRoutines("");
    // Working rows first (routines, then responsibilities, then check-ins), then what is paused,
    // then tracked pages, working ones first. The responsibility's wake schedule is not a row.
    expect(rows.map((row) => row.id)).toEqual([
      "r1",
      "responsibility:resp-1",
      "check-in-1",
      "paused-one",
      "tracked-page:t-1",
      "tracked-page:t-2",
    ]);
    expect(rows.map((row) => routineOwnerOf(row.id))).toEqual([
      "schedule",
      "responsibility",
      "schedule",
      "schedule",
      "tracked-page",
      "tracked-page",
    ]);
    expect(rows.find((row) => row.id === "responsibility:resp-1")).toMatchObject({
      botId: "writer",
      title: "Watch the launch",
      enabled: true,
    });
    expect(rows.find((row) => row.id === "tracked-page:t-1")).toMatchObject({
      botId: "writer",
      title: "Pricing page",
      schedule: "Every 2 hour(s)",
      enabled: true,
    });
  });

  it("reads responsibilities and tracked pages only from a computer that advertises them", async () => {
    const { client } = fakeHost({
      features: {},
      records: [record("resp-1")],
      trackings: [tracking("t-1")],
    });
    const { routines: rows } = await routines.listRoutines("");
    expect(rows.map((row) => row.id)).toEqual(["r1"]);
    expect(client.botResponsibilities).not.toHaveBeenCalled();
    expect(client.botTracking).not.toHaveBeenCalled();
  });

  it("reads responsibilities the way their panel opens and changes nothing", async () => {
    const { sent } = fakeHost({ features: ALL, records: [record("resp-1")] });
    await routines.listRoutines("");
    const asked = sent
      .filter(([method]) => method === "botResponsibilities")
      .map(([, request]) => request as { action: string; recordId?: string });
    // Only the owner's two reads: the control list, then each readable record by its id.
    expect(new Set(asked.map((request) => request.action))).toEqual(
      new Set(["control_snapshot", "snapshot"]),
    );
    expect(asked.filter((request) => request.action === "snapshot")).toEqual([
      expect.objectContaining({ recordId: "resp-1" }),
    ]);
    expect(writes(sent)).toEqual([]);
  });

  it("keeps a responsibility whose details are private as a row that says so", async () => {
    fakeHost({
      features: ALL,
      schedules: [],
      controls: [
        {
          id: "resp-private",
          target: record("x").target,
          revision: 2,
          status: "waiting",
          desiredState: "paused",
          code: "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
        },
      ],
    });
    const { routines: rows } = await routines.listRoutines("");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "responsibility:resp-private",
      title: "A responsibility",
      enabled: false,
    });
  });

  it("hides credential-shaped words in a title, an instruction, a page and a run's error (R70)", async () => {
    fakeHost({
      features: ALL,
      schedules: [
        schedule("r1", {
          name: `BORG_PASSPHRASE=${SECRET} borg create repo::a .`,
          prompt: `gpg --passphrase ${SECRET} -c notes.txt`,
          runs: [
            {
              id: "run-1",
              scheduledFor: "x",
              startedAt: "2026-12-03T09:00:00.000Z",
              endedAt: "2026-12-03T09:01:00.000Z",
              status: "failed",
              agentId: AGENT,
              output: null,
              error: `openssl rsa -passin pass:${SECRET} -in k.pem failed`,
            },
          ],
        }),
      ],
      records: [record("resp-1", { objective: `ssh-keygen -N ${SECRET} -f ./key` })],
      trackings: [tracking("t-1", { url: `https://example.com/?api_key=${SECRET}` })],
    });
    const { routines: rows } = await routines.listRoutines("");
    expect(JSON.stringify(rows)).not.toContain(SECRET);
    const runs = await routines.listRoutineRuns("", "r1");
    expect(JSON.stringify(runs)).not.toContain(SECRET);
  });

  it("names where a routine runs only when the computer offers the choice and it runs on Cloud", async () => {
    fakeHost({
      features: { botRunTarget: true },
      schedules: [schedule("r1", { runOn: { type: "cloud" } })],
    });
    expect((await routines.listRoutines("")).routines[0]!.schedule).toContain("on Amble Cloud");
    fakeHost({ features: {}, schedules: [schedule("r1", { runOn: { type: "cloud" } })] });
    expect((await routines.listRoutines("")).routines[0]!.schedule).not.toContain("Cloud");
    fakeHost({
      features: { botRunTarget: true },
      schedules: [schedule("r1", { runOn: { type: "local" } })],
    });
    expect((await routines.listRoutines("")).routines[0]!.schedule).not.toContain("Cloud");
  });

  it("orders rows by the shared rule, whatever order the owners answered in", () => {
    const row = (id: string, enabled: boolean) =>
      ({
        id,
        botId: "writer",
        schedule: "",
        cron: "",
        timezone: "",
        instruction: id,
        title: id,
        conversation: { id: "c", name: null, title: null, gone: false },
        enabled,
        nextRunAt: "",
        lastRun: null,
        goalId: null,
        createdAt: "",
      }) as const;
    const merged = mergeRoutineRows({
      schedules: [row("a", false), row("b", true), row("ci", true)],
      checkInIds: new Set(["ci"]),
      responsibilities: [{ row: row("responsibility:g", true), scheduleId: "b" }],
      trackedPages: [row("tracked-page:p", false), row("tracked-page:q", true)],
    });
    // "b" wakes the responsibility, so it is one of its starts and not a row of its own.
    expect(merged.map((entry) => entry.id)).toEqual([
      "responsibility:g",
      "ci",
      "a",
      "tracked-page:q",
      "tracked-page:p",
    ]);
  });
});

describe("changes to rows that are not schedules", () => {
  it("send nothing for a responsibility or a tracked page and say where to change it", async () => {
    const { sent } = fakeHost({
      features: ALL,
      records: [record("resp-1")],
      trackings: [tracking("t-1")],
    });
    for (const id of ["responsibility:resp-1", "tracked-page:t-1"]) {
      await expect(routines.pauseRoutine("", id)).rejects.toMatchObject({
        status: 409,
        code: ROUTINE_CHANGED_ELSEWHERE,
      });
      await expect(routines.resumeRoutine("", id)).rejects.toMatchObject({
        code: ROUTINE_CHANGED_ELSEWHERE,
      });
      await expect(routines.deleteRoutine("", id)).rejects.toMatchObject({
        code: ROUTINE_CHANGED_ELSEWHERE,
      });
      await expect(routines.updateRoutine("", id, { title: "x" })).rejects.toMatchObject({
        code: ROUTINE_CHANGED_ELSEWHERE,
      });
    }
    expect(writes(sent)).toEqual([]);
  });

  it("have no schedule runs, and reading them asks the host nothing", async () => {
    const { sent } = fakeHost({ features: ALL, records: [record("resp-1")] });
    expect(await routines.listRoutineRuns("", "responsibility:resp-1")).toEqual({
      runs: [],
      nextCursor: null,
    });
    expect(sent.filter(([method]) => method === "scheduleInspect")).toEqual([]);
  });
});

describe("a refused change", () => {
  it("shows the computer's own words, and still blocks the next change until its runs are read (R29)", async () => {
    const { client, sent } = fakeHost();
    client.scheduleResume.mockResolvedValueOnce({
      requestId: "r",
      error: "This Bot already has 20 routines running.",
      schedule: undefined,
    } as never);
    await expect(routines.resumeRoutine("", "r1")).rejects.toMatchObject({
      status: 409,
      code: "BOT_SCHEDULE_OUTCOME_UNKNOWN",
      message: expect.stringContaining("This Bot already has 20 routines running."),
    });
    const before = writes(sent).length;
    await expect(routines.pauseRoutine("", "r1")).rejects.toMatchObject({
      code: "BOT_SCHEDULE_OUTCOME_UNKNOWN",
    });
    expect(writes(sent)).toHaveLength(before);
    expect(uncertainSchedules.has("host:r1")).toBe(true);
    await routines.listRoutineRuns("", "r1");
    expect(uncertainSchedules.has("host:r1")).toBe(false);
  });
});

describe("Run now", () => {
  it("sends nothing when no question is bound, or when the person says no", async () => {
    const none = fakeHost();
    await expect(bindings.runRoutine("", "r1")).rejects.toMatchObject({
      code: bindings.ROUTINE_RUN_NOT_CONFIRMED,
    });
    expect(writes(none.sent)).toEqual([]);
    const no = vi.fn(async () => false);
    const refused = fakeHost({ confirmRoutineRun: no });
    await expect(bindings.runRoutine("", "r1")).rejects.toMatchObject({
      code: bindings.ROUTINE_RUN_CANCELLED,
    });
    expect(no).toHaveBeenCalledTimes(1);
    expect(writes(refused.sent)).toEqual([]);
  });

  it("asks once, then registers the chat and runs it once", async () => {
    const yes = vi.fn(async () => true);
    const { sent } = fakeHost({ confirmRoutineRun: yes });
    expect(await bindings.runRoutine("", "r1")).toEqual({ accepted: true, runId: "run-new" });
    expect(yes).toHaveBeenCalledTimes(1);
    expect(yes).toHaveBeenCalledWith({ id: "r1", name: "Routine r1" });
    expect(writes(sent)).toEqual(["botRuntime", "scheduleRunOnce"]);
  });

  it("sends nothing when another computer is bound while the person is asked", async () => {
    const { sent } = fakeHost({
      confirmRoutineRun: async () => {
        bindSeamHost(null);
        return true;
      },
    });
    await expect(bindings.runRoutine("", "r1")).rejects.toMatchObject({ code: "HOST_CHANGED" });
    expect(writes(sent)).toEqual([]);
  });

  it("is never run for a responsibility or a tracked page", async () => {
    const yes = vi.fn(async () => true);
    const { sent } = fakeHost({
      features: ALL,
      records: [record("resp-1")],
      confirmRoutineRun: yes,
    });
    await expect(bindings.runRoutine("", "responsibility:resp-1")).rejects.toMatchObject({
      code: ROUTINE_CHANGED_ELSEWHERE,
    });
    // Nobody is asked to confirm a run that cannot happen.
    expect(yes).not.toHaveBeenCalled();
    expect(writes(sent)).toEqual([]);
  });
});

describe("what the seams may ask the responsibilities and tracking owners", () => {
  it("is reading only: nothing in the seams creates, wakes, pauses, completes or removes through them", () => {
    const folder = path.join(HERE, "api");
    const used = { responsibilities: new Set<string>(), tracking: new Set<string>() };
    for (const file of readdirSync(folder).filter((name) => name.endsWith(".ts"))) {
      const text = readFileSync(path.join(folder, file), "utf8");
      for (const match of text.matchAll(/botResponsibilities\(\s*\{\s*action:\s*"(\w+)"/g))
        used.responsibilities.add(match[1]!);
      for (const match of text.matchAll(/botTracking\(\s*\{\s*action:\s*"(\w+)"/g))
        used.tracking.add(match[1]!);
    }
    expect([...used.responsibilities].sort()).toEqual(["control_snapshot", "snapshot"]);
    expect([...used.tracking]).toEqual(["list"]);
    // And no call passes a request built elsewhere, which this pin could not see.
    let calls = 0;
    for (const name of readdirSync(folder).filter((file) => file.endsWith(".ts"))) {
      const text = readFileSync(path.join(folder, name), "utf8");
      calls += text.match(/\.(botResponsibilities|botTracking)\(/g)?.length ?? 0;
    }
    expect(calls).toBe(3);
  });
});
