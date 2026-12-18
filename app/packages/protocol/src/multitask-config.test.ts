import { describe, expect, it } from "vitest";
import { OrchestrationConfigPatchSchema, SessionOutboundMessageSchema } from "./messages.js";

describe("optional multitask worker limit", () => {
  it("keeps old patches unchanged and doesn't default unrelated edits", () => {
    expect(OrchestrationConfigPatchSchema.parse({ enabled: true })).toEqual({ enabled: true });
    expect(OrchestrationConfigPatchSchema.parse({ maxWorkers: 2 })).toEqual({ maxWorkers: 2 });
  });
  it.each([0, 11, -1, 1.5, "2"])("rejects invalid cap %s", (maxWorkers) => {
    expect(OrchestrationConfigPatchSchema.safeParse({ maxWorkers }).success).toBe(false);
  });
  it.each([null, 1, 11, 100, Number.MAX_SAFE_INTEGER])(
    "accepts new concurrency setting %s",
    (maxConcurrentWorkers) => {
      expect(OrchestrationConfigPatchSchema.parse({ maxConcurrentWorkers })).toEqual({
        maxConcurrentWorkers,
      });
    },
  );
  it.each([0, -1, 1.5, "2", Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid concurrency %s",
    (maxConcurrentWorkers) => {
      expect(OrchestrationConfigPatchSchema.safeParse({ maxConcurrentWorkers }).success).toBe(
        false,
      );
    },
  );
  it("reads current and old host configuration without changing existing selections", () => {
    const message = (maxWorkers?: number) => ({
      type: "set_daemon_config_response",
      payload: {
        requestId: "settings",
        config: {
          mcp: { injectIntoAgents: false },
          orchestration: {
            enabled: true,
            subAgents: [{ provider: "opencode", model: "opencode/space-bunny-free" }],
            ...(maxWorkers === undefined ? {} : { maxWorkers }),
          },
        },
      },
    });
    expect(SessionOutboundMessageSchema.parse(message())).toMatchObject(message());
    expect(SessionOutboundMessageSchema.parse(message(3))).toMatchObject(message(3));
  });
});

describe("optional model choice switch", () => {
  it("is absent from unrelated patches so the default stays off", () => {
    expect(OrchestrationConfigPatchSchema.parse({ enabled: true })).toEqual({ enabled: true });
  });
  it("accepts only a boolean", () => {
    expect(OrchestrationConfigPatchSchema.parse({ autoSelectModels: true })).toEqual({
      autoSelectModels: true,
    });
    expect(OrchestrationConfigPatchSchema.safeParse({ autoSelectModels: "yes" }).success).toBe(
      false,
    );
  });
});

describe("fixed subagent permission level", () => {
  it.each(["ask", "auto", "full", null] as const)(
    "accepts %s and keeps it out of unrelated patches",
    (workerPermissionLevel) => {
      expect(OrchestrationConfigPatchSchema.parse({ workerPermissionLevel })).toEqual({
        workerPermissionLevel,
      });
      expect(OrchestrationConfigPatchSchema.parse({ enabled: true })).toEqual({ enabled: true });
    },
  );
  it.each(["off", "", true, 1])("rejects invalid worker level %s", (workerPermissionLevel) => {
    expect(OrchestrationConfigPatchSchema.safeParse({ workerPermissionLevel }).success).toBe(false);
  });
});
