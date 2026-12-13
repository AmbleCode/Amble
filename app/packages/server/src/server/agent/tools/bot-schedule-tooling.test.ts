import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { ScheduleService, type ScheduleServiceOptions } from "../../schedule/service.js";
import { createPaseoToolCatalog, type PaseoToolHostDependencies } from "./paseo-tools.js";
import { createProviderSnapshotManagerStub } from "../../test-utils/session-stubs.js";

const descriptor = {
  version: 1,
  dotId: "dot",
  name: "Growth",
  instructions: "research",
  createdAt: 1,
};
const botsLabels = { [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) };

const BOT = "60e57a79-d882-4d07-b00d-692632819cf3";
const CALLER = "11111111-2222-4333-8444-555555555555";
const PLAIN = "ffbb6d96-5f0a-4bea-80d9-6dec5eeba5f9";

let home: string;
let denied: Set<string>;
let authorizeCalls: Array<[string, string | undefined]>;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "bot-schedule-tooling-"));
  denied = new Set();
  authorizeCalls = [];
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

function makeService(): ScheduleService {
  const agents: Record<
    string,
    { id: string; labels: Record<string, string>; workspaceId: string }
  > = {
    [BOT]: { id: BOT, labels: botsLabels, workspaceId: "ws" },
    [PLAIN]: { id: PLAIN, labels: {}, workspaceId: "ws" },
  };
  return new ScheduleService({
    paseoHome: home,
    logger: createTestLogger(),
    agentManager: {
      getPluginTools: () => [],
      getAgent: (id: string) =>
        agents[id] ? { ...agents[id], pendingPermissions: new Map(), lifecycle: "idle" } : null,
      managedAiScreeningOriginForAgent: () => undefined,
      // Heartbeat sync and run bookkeeping the schedule service calls on an agent-target schedule.
      setDaemonBackgroundWork: () => {},
      removeDaemonBackgroundWork: () => {},
      hasInFlightRun: () => false,
      getCurrentForegroundRun: () => null,
    },
    agentStorage: { get: async (id: string) => agents[id] ?? null },
    runner: async () => ({ agentId: BOT, output: "ok" }),
  } as unknown as ScheduleServiceOptions);
}

function catalogFor(
  callerAgentId: string | undefined,
  scheduleService: ScheduleService,
  callerWorkspace = "ws",
  coordinatorScope?: (callerAgentId: string) => Promise<ReadonlySet<string> | null>,
) {
  const agents: Record<
    string,
    { id: string; labels: Record<string, string>; workspaceId: string }
  > = {
    [BOT]: { id: BOT, labels: botsLabels, workspaceId: "ws" },
    [PLAIN]: { id: PLAIN, labels: {}, workspaceId: "ws" },
    [CALLER]: { id: CALLER, labels: {}, workspaceId: callerWorkspace },
  };
  return createPaseoToolCatalog({
    callerAgentId,
    scheduleService,
    agentManager: {
      getPluginTools: () => [],
      getAgent: (id: string) => agents[id] ?? null,
      managedAiScreeningOriginForAgent: () => undefined,
    },
    agentStorage: { get: async (id: string) => agents[id] ?? null },
    providerSnapshotManager: createProviderSnapshotManagerStub().manager,
    logger: createTestLogger(),
    botAgentSetups: {
      service: {},
      authorize: async (caller: string, target?: string) => {
        authorizeCalls.push([caller, target]);
        return !(target && denied.has(target));
      },
      ...(coordinatorScope ? { coordinator: { scope: coordinatorScope } } : {}),
    },
  } as unknown as PaseoToolHostDependencies);
}

async function seed(service: ScheduleService, agentId: string) {
  return service.createOrReplace({
    name: "Bot: Growth",
    prompt: "check",
    cadence: { type: "cron", expression: "5 * * * *" },
    target: { type: "agent", agentId },
    runOnCreate: false,
  } as never);
}

interface ToolResult {
  structuredContent: {
    schedules: { id: string }[];
    target: { agentId: string };
    cadence: { expression: string; timezone?: string };
    success: boolean;
    status: string;
    runs: unknown[];
  };
}

describe("generic schedule tools manage Bot agent schedules", () => {
  test("list, inspect, update cron+timezone, pause, resume, run, logs, delete", async () => {
    const service = makeService();
    const { id } = await seed(service, BOT);
    const tools = catalogFor(CALLER, service);
    const call = (name: string, input: object) =>
      tools.executeTool(name, input) as Promise<ToolResult>;

    const listed = await call("list_schedules", {});
    expect(listed.structuredContent.schedules.map((s: { id: string }) => s.id)).toContain(id);
    expect(authorizeCalls).toContainEqual([CALLER, BOT]);
    expect((await call("inspect_schedule", { id })).structuredContent.target.agentId).toBe(BOT);

    const updated = (
      await call("update_schedule", { id, cron: "5 */3 * * *", timezone: "America/New_York" })
    ).structuredContent;
    expect(updated.cadence).toMatchObject({
      expression: "5 */3 * * *",
      timezone: "America/New_York",
    });
    expect((await call("pause_schedule", { id })).structuredContent.success).toBe(true);
    expect((await call("inspect_schedule", { id })).structuredContent.status).toBe("paused");
    await call("resume_schedule", { id });
    expect((await call("inspect_schedule", { id })).structuredContent.status).toBe("active");
    await call("run_schedule_once", { id });
    expect((await call("schedule_logs", { id })).structuredContent.runs.length).toBe(1);
    await call("delete_schedule", { id });
    await expect(call("inspect_schedule", { id })).rejects.toThrow("Schedule not found");
  });

  test("persists across a service restart", async () => {
    const { id } = await seed(makeService(), BOT);
    const restarted = catalogFor(CALLER, makeService());
    await restarted.executeTool("update_schedule", { id, cron: "35 */3 * * *" });
    const after = (await restarted.executeTool("inspect_schedule", {
      id,
    })) as unknown as ToolResult;
    expect(after.structuredContent.cadence.expression).toBe("35 */3 * * *");
  });

  test("unauthorized caller neither sees nor edits it", async () => {
    const service = makeService();
    const { id } = await seed(service, BOT);
    denied.add(BOT);
    const tools = catalogFor(CALLER, service);
    const listed = (await tools.executeTool("list_schedules", {})) as unknown as ToolResult;
    expect(listed.structuredContent.schedules).toEqual([]);
    for (const [name, extra] of [
      ["inspect_schedule", {}],
      ["pause_schedule", {}],
      ["delete_schedule", {}],
      ["update_schedule", { cron: "0 * * * *" }],
      ["run_schedule_once", {}],
      ["schedule_logs", {}],
    ] as const) {
      await expect(tools.executeTool(name, { id, ...extra })).rejects.toThrow("Schedule not found");
    }
    expect((await service.inspect(id)).status).toBe("active");
  });

  test("callers without an agent session are denied", async () => {
    const service = makeService();
    const { id } = await seed(service, BOT);
    const tools = catalogFor(undefined, service);
    await expect(tools.executeTool("pause_schedule", { id })).rejects.toThrow("Schedule not found");
  });

  test("negative control: a non-Music agent heartbeat stays hidden", async () => {
    const service = makeService();
    const { id } = await seed(service, PLAIN);
    const tools = catalogFor(CALLER, service);
    expect(
      ((await tools.executeTool("list_schedules", {})) as unknown as ToolResult).structuredContent
        .schedules,
    ).toEqual([]);
    await expect(tools.executeTool("delete_schedule", { id })).rejects.toThrow(
      "Schedule not found",
    );
    expect((await service.inspect(id)).id).toBe(id);
  });

  test("provider/model changes are rejected for a Bot agent schedule", async () => {
    const service = makeService();
    const { id } = await seed(service, BOT);
    await expect(
      catalogFor(CALLER, service).executeTool("update_schedule", { id, cwd: "/tmp" }),
    ).rejects.toThrow("not valid for a Bot schedule");
  });

  test("a Bot in another workspace is visible and manageable (Bots run in their own workspace)", async () => {
    const service = makeService();
    const { id } = await seed(service, BOT);
    // The caller lives in a project workspace; every Bot lives in a hidden Bots workspace.
    const tools = catalogFor(CALLER, service, "other-workspace");
    const call = (name: string, input: object) =>
      tools.executeTool(name, input) as Promise<ToolResult>;
    expect(
      (await call("list_schedules", {})).structuredContent.schedules.map((s) => s.id),
    ).toContain(id);
    expect((await call("inspect_schedule", { id })).structuredContent.target.agentId).toBe(BOT);
    expect((await call("schedule_logs", { id })).structuredContent.runs).toEqual([]);
    expect((await call("pause_schedule", { id })).structuredContent.success).toBe(true);
    expect(authorizeCalls).toContainEqual([CALLER, BOT]);
  });

  test("negative control: authorization, not the workspace, is the boundary", async () => {
    const service = makeService();
    const { id } = await seed(service, BOT);
    denied.add(BOT);
    const tools = catalogFor(CALLER, service, "other-workspace");
    expect(
      ((await tools.executeTool("list_schedules", {})) as unknown as ToolResult).structuredContent
        .schedules,
    ).toEqual([]);
    await expect(tools.executeTool("delete_schedule", { id })).rejects.toThrow(
      "Schedule not found",
    );
    expect((await service.inspect(id)).status).toBe("active");
  });
});

describe("a project Coordinator manages only its own project's bot schedules", () => {
  const scope = async (caller: string) => (caller === CALLER ? new Set([BOT]) : null);

  test("it lists, pauses and resumes a project bot's schedule", async () => {
    const service = makeService();
    const { id } = await seed(service, BOT);
    const tools = catalogFor(CALLER, service, "ws", scope);
    const listed = (await tools.executeTool("list_schedules", {})) as ToolResult;
    expect(listed.structuredContent.schedules.map((row) => row.id)).toContain(id);
    expect(
      ((await tools.executeTool("pause_schedule", { id })) as ToolResult).structuredContent.success,
    ).toBe(true);
    expect(
      ((await tools.executeTool("resume_schedule", { id })) as ToolResult).structuredContent
        .success,
    ).toBe(true);
  });

  test("a bot outside its project, and a standalone schedule, stay hidden and untouchable", async () => {
    const service = makeService();
    const other = await seed(service, BOT);
    const standalone = await service.createOrReplace({
      name: "Standalone",
      prompt: "check",
      cadence: { type: "cron", expression: "7 * * * *" },
      target: { type: "new-agent", config: { provider: "codex", cwd: home } },
      runOnCreate: false,
    } as never);
    const outside = async (caller: string) => (caller === CALLER ? new Set<string>() : null);
    const tools = catalogFor(CALLER, service, "ws", outside);
    const listed = (await tools.executeTool("list_schedules", {})) as ToolResult;
    expect(listed.structuredContent.schedules.map((row) => row.id)).toEqual([]);
    await expect(tools.executeTool("pause_schedule", { id: other.id })).rejects.toThrow(
      "Schedule not found",
    );
    await expect(tools.executeTool("pause_schedule", { id: standalone.id })).rejects.toThrow(
      "Schedule not found",
    );
    // An ordinary caller (no Coordinator scope) keeps the existing behavior.
    const ordinary = catalogFor(PLAIN, service, "ws", outside);
    const all = (await ordinary.executeTool("list_schedules", {})) as ToolResult;
    expect(all.structuredContent.schedules.map((row) => row.id)).toContain(standalone.id);
  });
});
