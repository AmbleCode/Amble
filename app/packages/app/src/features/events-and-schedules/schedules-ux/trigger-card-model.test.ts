import { describe, expect, it } from "vitest";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import {
  isScheduleTriggerTool,
  parseScheduleTrigger,
  resolveScheduleLookup,
  scheduleToolLeaf,
} from "./trigger-card-model";

const summary = {
  id: "sched-1",
  name: "Morning digest",
  prompt: "Summarise the inbox",
  cadence: { type: "cron", expression: "0 9 * * *", timezone: "UTC" },
  target: { type: "new-agent", config: { provider: "claude", cwd: "/work" } },
  status: "active",
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
  nextRunAt: "2026-06-02T09:00:00.000Z",
  lastRunAt: null,
  pausedAt: null,
  expiresAt: null,
  maxRuns: null,
};

function unknown(input: unknown, output: unknown): ToolCallDetail {
  return { type: "unknown", input, output } as ToolCallDetail;
}

describe("scheduleToolLeaf", () => {
  it("strips every supported prefix style", () => {
    expect(scheduleToolLeaf("create_schedule")).toBe("create_schedule");
    expect(scheduleToolLeaf("mcp__paseo__create_schedule")).toBe("create_schedule");
    expect(scheduleToolLeaf("paseo.create_schedule")).toBe("create_schedule");
    expect(isScheduleTriggerTool("mcp__lyre__pause_schedule")).toBe(true);
    expect(isScheduleTriggerTool("schedule_message")).toBe(true);
    expect(isScheduleTriggerTool("list_schedules")).toBe(false);
    expect(isScheduleTriggerTool("delete_schedule")).toBe(false);
  });
});

describe("parseScheduleTrigger", () => {
  it("reads a created schedule from structured output", () => {
    const trigger = parseScheduleTrigger(
      "create_schedule",
      "completed",
      unknown({ prompt: "x" }, { structuredContent: summary }),
    );
    expect(trigger?.kind).toBe("created");
    expect(trigger?.scheduleId).toBe("sched-1");
    expect(trigger?.reported?.name).toBe("Morning digest");
  });

  it("reads output delivered as MCP text content", () => {
    const trigger = parseScheduleTrigger(
      "mcp__paseo__create_heartbeat",
      "completed",
      unknown({}, { content: [{ type: "text", text: JSON.stringify(summary) }] }),
    );
    expect(trigger?.kind).toBe("created");
    expect(trigger?.scheduleId).toBe("sched-1");
  });

  it("falls back to the input id for pause and resume, which return only success", () => {
    const paused = parseScheduleTrigger(
      "pause_schedule",
      "completed",
      unknown({ id: "sched-9" }, { structuredContent: { success: true } }),
    );
    expect(paused).toEqual({ kind: "paused", scheduleId: "sched-9", reported: null });
    expect(
      parseScheduleTrigger("resume_schedule", "completed", unknown({ id: "sched-9" }, null))?.kind,
    ).toBe("resumed");
  });

  it("treats update as an edit", () => {
    expect(
      parseScheduleTrigger("update_schedule", "completed", unknown({ id: "sched-2" }, null))?.kind,
    ).toBe("updated");
  });

  it("draws no card for unfinished or failed calls", () => {
    const detail = unknown({ id: "x" }, { structuredContent: summary });
    expect(parseScheduleTrigger("create_schedule", "running", detail)).toBeNull();
    expect(parseScheduleTrigger("create_schedule", "failed", detail)).toBeNull();
  });

  it("draws no card when no schedule id can be established", () => {
    expect(
      parseScheduleTrigger("create_schedule", "completed", unknown({}, "not json")),
    ).toBeNull();
    expect(parseScheduleTrigger("pause_schedule", "completed", unknown({}, null))).toBeNull();
  });

  it("ignores other tools and non-generic details", () => {
    expect(parseScheduleTrigger("list_schedules", "completed", unknown({}, {}))).toBeNull();
    expect(parseScheduleTrigger("create_schedule", "completed", undefined)).toBeNull();
    expect(
      parseScheduleTrigger("create_schedule", "completed", {
        type: "plain_text",
        text: "x",
      } as ToolCallDetail),
    ).toBeNull();
  });
});

describe("resolveScheduleLookup", () => {
  it("never claims missing before the list loads", () => {
    expect(
      resolveScheduleLookup({ loadStatus: "loading", hostFailed: false, found: false }),
    ).toEqual({ status: "checking" });
    expect(
      resolveScheduleLookup({ loadStatus: "connecting", hostFailed: false, found: false }),
    ).toEqual({ status: "checking" });
  });

  it("reports a failed host instead of a missing schedule", () => {
    expect(resolveScheduleLookup({ loadStatus: "loaded", hostFailed: true, found: false })).toEqual(
      {
        status: "host-unavailable",
      },
    );
  });

  it("distinguishes found from missing", () => {
    expect(resolveScheduleLookup({ loadStatus: "loaded", hostFailed: false, found: true })).toEqual(
      {
        status: "found",
      },
    );
    expect(
      resolveScheduleLookup({ loadStatus: "loaded", hostFailed: false, found: false }),
    ).toEqual({ status: "missing" });
  });
});
