import { expect, test } from "vitest";
import type { ScheduleRun } from "@getpaseo/protocol/schedule/types";
import { scheduleRunReceipt } from "./run-receipts.js";

const run: ScheduleRun = {
  id: "original-run",
  agentId: "original-agent",
  workspaceId: "original-workspace",
  scheduledFor: "2026-10-18T10:00:00.000Z",
  startedAt: "2026-10-18T10:00:01.000Z",
  endedAt: "2026-10-18T10:00:10.000Z",
  status: "failed",
  error: "Daemon restarted before the scheduled run completed",
  output: null,
};

test("receipt identity and original target are immutable copies of committed run metadata", () => {
  const receipt = scheduleRunReceipt("schedule", run)!;
  expect(receipt).toMatchObject({
    scheduleId: "schedule",
    runId: "original-run",
    agentId: "original-agent",
    workspaceId: "original-workspace",
    status: "failed",
    error: run.error,
  });
  expect(Object.isFrozen(receipt)).toBe(true);
  const edited = { ...run, agentId: "new-agent", workspaceId: "new-workspace" };
  expect(receipt.agentId).not.toBe(edited.agentId);
  expect(receipt.workspaceId).not.toBe(edited.workspaceId);
});

test("retry reconstructs the same start without adding final outcome or another provider attempt", () => {
  const first = scheduleRunReceipt("schedule", {
    ...run,
    status: "running",
    error: null,
    endedAt: null,
  });
  const retried = scheduleRunReceipt("schedule", run, "running");
  expect(retried).toEqual(first);
  expect(retried).not.toHaveProperty("output");
});

test("legacy missing scope never guesses the current workspace or agent", () => {
  expect(scheduleRunReceipt("schedule", { ...run, workspaceId: undefined })).toBeNull();
  expect(scheduleRunReceipt("schedule", { ...run, agentId: null })).toBeNull();
  expect(scheduleRunReceipt("schedule", { ...run, workspaceId: null })).toMatchObject({
    workspaceId: null,
  });
});
