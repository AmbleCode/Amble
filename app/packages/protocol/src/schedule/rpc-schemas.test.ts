// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  ScheduleCancelRunRequestSchema,
  ScheduleCancelRunResponseSchema,
  ScheduleCreateRequestSchema,
  ScheduleUpdateRequestSchema,
} from "./rpc-schemas.js";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "../messages.js";

describe("schedule RPC schemas", () => {
  it.each(["agent", "plan", "debug", "multitask", "ask"])(
    "accepts %s task intent independently of provider mode",
    (taskMode) => {
      const created = ScheduleCreateRequestSchema.parse({
        type: "schedule/create",
        requestId: "create",
        prompt: "Check status",
        taskMode,
        cadence: { type: "cron", expression: "0 9 * * *" },
        target: {
          type: "new-agent",
          config: { provider: "claude", cwd: "/repo", modeId: "default" },
        },
      });
      expect(created.taskMode).toBe(taskMode);
      expect(created.target).toMatchObject({ config: { modeId: "default" } });
      expect(
        ScheduleUpdateRequestSchema.parse({
          type: "schedule/update",
          requestId: "update",
          scheduleId: "schedule",
          taskMode,
        }).taskMode,
      ).toBe(taskMode);
    },
  );

  it.each(["orchestrate", "bypassPermissions", "unknown"])(
    "rejects invalid task intent %s",
    (taskMode) => {
      expect(
        ScheduleUpdateRequestSchema.safeParse({
          type: "schedule/update",
          requestId: "update",
          scheduleId: "schedule",
          taskMode,
        }).success,
      ).toBe(false);
      expect(
        ScheduleCreateRequestSchema.safeParse({
          type: "schedule/create",
          requestId: "create",
          prompt: "Check",
          taskMode,
          cadence: { type: "cron", expression: "0 9 * * *" },
          target: { type: "new-agent", config: { provider: "claude", cwd: "/repo" } },
        }).success,
      ).toBe(false);
    },
  );

  it("accepts an optional Bot run placement and leaves it absent for old peers", () => {
    const created = ScheduleCreateRequestSchema.parse({
      type: "schedule/create",
      requestId: "placement",
      prompt: "Check the inbox",
      cadence: { type: "cron", expression: "0 9 * * *" },
      target: { type: "agent", agentId: "11111111-1111-4111-8111-111111111111" },
      runOn: { type: "cloud" },
    });
    expect(created.runOn).toEqual({ type: "cloud" });
    const legacy = ScheduleCreateRequestSchema.parse({
      type: "schedule/create",
      requestId: "legacy",
      prompt: "Check the inbox",
      cadence: { type: "cron", expression: "0 9 * * *" },
      target: { type: "agent", agentId: "11111111-1111-4111-8111-111111111111" },
    });
    expect(legacy.runOn).toBeUndefined();
    expect(
      ScheduleUpdateRequestSchema.parse({
        type: "schedule/update",
        requestId: "placement",
        scheduleId: "schedule",
        runOn: { type: "local" },
      }).runOn,
    ).toEqual({ type: "local" });
  });

  it("round-trips new-agent run options on create requests", () => {
    expect(
      ScheduleCreateRequestSchema.parse({
        type: "schedule/create",
        requestId: "request-1",
        prompt: "Run the task",
        cadence: { type: "every", everyMs: 60_000 },
        target: {
          type: "new-agent",
          config: {
            provider: "claude",
            cwd: "/tmp/project",
            thinkingOptionId: "think-hard",
            archiveOnFinish: false,
            isolation: "worktree",
          },
        },
      }),
    ).toEqual({
      type: "schedule/create",
      requestId: "request-1",
      prompt: "Run the task",
      cadence: { type: "every", everyMs: 60_000 },
      target: {
        type: "new-agent",
        config: {
          provider: "claude",
          cwd: "/tmp/project",
          thinkingOptionId: "think-hard",
          archiveOnFinish: false,
          isolation: "worktree",
        },
      },
    });
  });

  it("round-trips new-agent run options on update requests", () => {
    expect(
      ScheduleUpdateRequestSchema.parse({
        type: "schedule/update",
        requestId: "request-1",
        scheduleId: "schedule-1",
        newAgentConfig: {
          thinkingOptionId: "think-hard",
          archiveOnFinish: false,
          isolation: "worktree",
          title: "Named run",
          providerOptions: { reasoning: "high" },
          featureValues: { auto_accept: true },
          systemPrompt: "Be brief",
        },
      }),
    ).toEqual({
      type: "schedule/update",
      requestId: "request-1",
      scheduleId: "schedule-1",
      newAgentConfig: {
        thinkingOptionId: "think-hard",
        archiveOnFinish: false,
        isolation: "worktree",
        title: "Named run",
        providerOptions: { reasoning: "high" },
        featureValues: { auto_accept: true },
        systemPrompt: "Be brief",
      },
    });
  });
});

describe("captured schedule run cancellation", () => {
  const request = {
    type: "schedule/cancel-run" as const,
    requestId: "request-1",
    scheduleId: "schedule-1",
    runId: "run-1",
  };

  it("registers the exact request in the existing session union without changing run-once", () => {
    expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
    const legacy = { type: "schedule/run-once", requestId: "legacy", scheduleId: "schedule-1" };
    expect(SessionInboundMessageSchema.parse(legacy)).toEqual(legacy);
  });

  it.each(["requestId", "scheduleId", "runId"])("rejects an empty %s", (key) => {
    expect(ScheduleCancelRunRequestSchema.safeParse({ ...request, [key]: "" }).success).toBe(false);
  });

  it.each(["turnID", "turnId", "clientMessageID", "callback"])(
    "rejects caller-supplied %s rather than accepting provider/admission authority",
    (key) => {
      expect(
        ScheduleCancelRunRequestSchema.safeParse({ ...request, [key]: "not-authority" }).success,
      ).toBe(false);
    },
  );

  it.each(["settled", "refused", "not_running", "not_current", "unavailable"] as const)(
    "round-trips the %s disposition and all correlation IDs through the outbound union",
    (status) => {
      const response = {
        type: "schedule/cancel-run/response",
        payload: {
          requestId: request.requestId,
          scheduleId: request.scheduleId,
          runId: request.runId,
          status,
          error: null,
        },
      };
      expect(ScheduleCancelRunResponseSchema.parse(response)).toEqual(response);
      expect(SessionOutboundMessageSchema.parse(response)).toEqual(response);
    },
  );

  it("bounds only the new response error and rejects invented success statuses", () => {
    const response = {
      type: "schedule/cancel-run/response",
      payload: {
        requestId: request.requestId,
        scheduleId: request.scheduleId,
        runId: request.runId,
        status: "refused",
        error: "e".repeat(1024),
      },
    };
    expect(ScheduleCancelRunResponseSchema.safeParse(response).success).toBe(true);
    expect(
      ScheduleCancelRunResponseSchema.safeParse({
        ...response,
        payload: {
          ...response.payload,
          error: "e".repeat(1025),
        },
      }).success,
    ).toBe(false);
    expect(
      ScheduleCancelRunResponseSchema.safeParse({
        ...response,
        payload: {
          ...response.payload,
          error: null,
          status: "cancelled",
        },
      }).success,
    ).toBe(false);
  });

  it("preserves absent/false peer support and explicitly parses true without enabling by default", () => {
    const legacy = { status: "server_info", serverId: "host" };
    expect(ServerInfoStatusPayloadSchema.parse(legacy).features).toBeUndefined();
    expect(
      ServerInfoStatusPayloadSchema.parse({ ...legacy, features: {} }).features,
    ).not.toHaveProperty("scheduleRunCancellation");
    for (const supported of [false, true]) {
      expect(
        ServerInfoStatusPayloadSchema.parse({
          ...legacy,
          features: {
            scheduleRunCancellation: supported,
          },
        }).features?.scheduleRunCancellation,
      ).toBe(supported);
    }
  });
});
