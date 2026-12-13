// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import pino from "pino";
import { ScheduleSession } from "./schedule-session.js";
import { createStub } from "../../test-utils/class-mocks.js";
import { findByType } from "../../test-utils/session-stubs.js";
import type { SessionOutboundMessage } from "../../messages.js";
import type { ScheduleService } from "../../schedule/service.js";

function makeSession(schedule: { [K in keyof ScheduleService]?: unknown }) {
  const emitted: SessionOutboundMessage[] = [];
  const session = new ScheduleSession({
    host: { emit: (message) => emitted.push(message) },
    scheduleService: createStub<ScheduleService>(schedule),
    logger: pino({ level: "silent" }),
  });
  return { session, emitted };
}

describe("ScheduleSession", () => {
  it("schedule/create returns a summary with the runs stripped", async () => {
    const stored = {
      id: "s1",
      routingEntryBlocked: true,
      name: null,
      prompt: "p",
      cadence: { type: "every" as const, everyMs: 1000 },
      target: { type: "agent" as const, agentId: "a" },
      status: "active" as const,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: null,
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [
        {
          id: "run-1",
          scheduledFor: "2026-01-01T00:00:00.000Z",
          startedAt: "2026-01-01T00:00:00.000Z",
          endedAt: null,
          status: "running" as const,
          agentId: null,
          output: null,
          error: null,
        },
      ],
    };
    const { session, emitted } = makeSession({ create: async () => stored });

    await session.handleScheduleCreateRequest({
      type: "schedule/create",
      requestId: "sc1",
      prompt: "p",
      cadence: { type: "every", everyMs: 1000 },
      target: { type: "agent", agentId: "a" },
    });

    const response = findByType(emitted, "schedule/create/response");
    expect(response?.payload.schedule).toBeDefined();
    expect(response?.payload.schedule).not.toHaveProperty("runs");
    expect(response?.payload.schedule).not.toHaveProperty("routingEntryBlocked");
    expect(response?.payload.schedule.id).toBe("s1");
  });

  it("schedule/create remaps a self target to an agent target before creating", async () => {
    let received: Parameters<ScheduleService["create"]>[0] | undefined;
    const stored = {
      id: "s2",
      name: null,
      prompt: "p",
      cadence: { type: "every" as const, everyMs: 1000 },
      target: { type: "agent" as const, agentId: "agent-9" },
      status: "active" as const,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: null,
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    };
    const { session, emitted } = makeSession({
      create: async (input: Parameters<ScheduleService["create"]>[0]) => {
        received = input;
        return stored;
      },
    });

    await session.handleScheduleCreateRequest({
      type: "schedule/create",
      requestId: "sc2",
      prompt: "p",
      cadence: { type: "every", everyMs: 1000 },
      target: { type: "self", agentId: "agent-9" },
    });

    expect(received?.target).toEqual({ type: "agent", agentId: "agent-9" });
    expect(findByType(emitted, "schedule/create/response")?.payload.error).toBeNull();
  });
});

describe("ScheduleSession for another device", () => {
  const refused = () => Promise.reject(new Error("REMOTE_MODEL_DENIED"));

  function remote(target: unknown) {
    const emitted: SessionOutboundMessage[] = [];
    const changed: string[] = [];
    const change = (name: string) => async () => {
      changed.push(name);
      throw new Error("unreachable");
    };
    const session = new ScheduleSession({
      host: { emit: (message) => emitted.push(message) },
      scheduleService: createStub<ScheduleService>({
        inspect: async () => ({ cadence: { type: "every", everyMs: 1000 }, target }),
        create: change("create"),
        update: change("update"),
        resume: change("resume"),
        runOnce: change("runOnce"),
      }),
      supportsAt: () => true,
      promptAuthority: () => ({
        agent: refused,
        provider: (provider) => {
          if (provider !== "ordinary") throw new Error("REMOTE_MODEL_DENIED");
        },
      }),
      logger: pino({ level: "silent" }),
    });
    return { session, emitted, changed };
  }

  it("cannot schedule, edit, resume or run a prompt to a chat it may not message", async () => {
    const target = { type: "agent" as const, agentId: "a" };
    const { session, emitted, changed } = remote(target);
    await session.handleScheduleCreateRequest({
      type: "schedule/create",
      requestId: "create",
      prompt: "p",
      cadence: { type: "every", everyMs: 1000 },
      target,
    });
    await session.handleScheduleUpdateRequest({
      type: "schedule/update",
      requestId: "update",
      scheduleId: "s",
      prompt: "other",
    });
    await session.handleScheduleResumeRequest({
      type: "schedule/resume",
      requestId: "resume",
      scheduleId: "s",
    });
    await session.handleScheduleRunOnceRequest({
      type: "schedule/run-once",
      requestId: "run",
      scheduleId: "s",
    });
    expect(changed).toEqual([]);
    expect(emitted).toHaveLength(4);
    for (const message of emitted)
      expect(message).toMatchObject({
        type: "rpc_error",
        payload: { error: "REMOTE_MODEL_DENIED" },
      });
  });

  it("cannot move a new-chat schedule onto a provider it may not use", async () => {
    const { session, emitted, changed } = remote({
      type: "new-agent",
      config: { provider: "ordinary", cwd: "/w" },
    });
    await session.handleScheduleUpdateRequest({
      type: "schedule/update",
      requestId: "update",
      scheduleId: "s",
      newAgentConfig: { provider: "code-plan" },
    });
    expect(changed).toEqual([]);
    expect(emitted[0]).toMatchObject({ payload: { error: "REMOTE_MODEL_DENIED" } });
  });
});
