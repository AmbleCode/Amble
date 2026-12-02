import { expect, it, vi } from "vitest";
import { createScheduleReceiptWriter, type ScheduleReceiptScope } from "./index.js";
import type { ScheduleRunReceipt } from "../../../server/schedule/service.js";

const receipt: ScheduleRunReceipt = {
  scheduleId: "schedule-one",
  runId: "run-one",
  agentId: "agent-one",
  workspaceId: "workspace-one",
  scheduledFor: "2026-10-18T12:00:00.000Z",
  startedAt: "2026-10-18T12:00:01.000Z",
  endedAt: "2026-10-18T12:00:04.000Z",
  status: "succeeded",
  error: null,
};
function setup() {
  const rows: { item: { type: string; message: string } }[] = [];
  let current: ScheduleReceiptScope | null = {
    workspaceId: "workspace-one",
    principalId: null,
    ownerKey: "owner",
    active: true,
    foreignExecution: false,
  };
  let allowed = true;
  const read = vi.fn(async () => rows);
  const append = vi.fn(
    async (
      _receipt: ScheduleRunReceipt,
      item: { type: "notification"; level: "info" | "warning"; message: string },
    ) => {
      rows.push({ item });
    },
  );
  const ports = {
    scope: async () => current,
    allowed: async () => allowed,
    workspaceCurrent: async () => true,
    read,
    append,
  };
  return {
    rows,
    read,
    append,
    ports,
    write: createScheduleReceiptWriter(ports),
    deny: () => {
      allowed = false;
    },
    replace: (scope: ScheduleReceiptScope | null) => {
      current = scope;
    },
  };
}
it("writes committed start/result markers once, including after writer recreation", async () => {
  const fixture = setup();
  await Promise.all([fixture.write(receipt), fixture.write(receipt)]);
  await createScheduleReceiptWriter(fixture.ports)(receipt);
  expect(fixture.append).toHaveBeenCalledTimes(2);
  expect(fixture.rows[0]?.item.message).toContain("Provider acceptance is not implied");
  expect(fixture.rows[1]?.item.message).toContain("succeeded");
});
it("recovers a lost append acknowledgement without duplicating the receipt", async () => {
  const fixture = setup();
  fixture.append.mockImplementationOnce(async (_receipt, item) => {
    fixture.rows.push({ item });
    throw new Error("Lost acknowledgement");
  });
  await expect(fixture.write(receipt)).rejects.toThrow("Lost acknowledgement");
  await fixture.write(receipt);
  expect(fixture.rows).toHaveLength(2);
  expect(fixture.append).toHaveBeenCalledTimes(2);
});
it("never copies raw failure diagnostics or provider output into history", async () => {
  const fixture = setup();
  await fixture.write({
    ...receipt,
    status: "failed",
    error: "secret-token at C:\\Users\\private-file",
  });
  expect(JSON.stringify(fixture.rows)).not.toContain("secret-token");
  expect(JSON.stringify(fixture.rows)).not.toContain("private-file");
  expect(fixture.rows.at(-1)?.item.message).toContain("failed");
});
it("denies changed workspace/owner and current revocation before append", async () => {
  for (const change of ["workspace", "owner", "revoke"]) {
    const fixture = setup();
    fixture.read.mockImplementation(async () => {
      if (change === "revoke") fixture.deny();
      else
        fixture.replace({
          workspaceId: change === "workspace" ? "replacement" : "workspace-one",
          principalId: null,
          ownerKey: change === "owner" ? "other-owner" : "owner",
          active: true,
          foreignExecution: false,
        });
      return [];
    });
    // An operation cannot reuse authority captured before its read await.
    await expect(fixture.write(receipt)).rejects.toThrow("DENIED");
    expect(fixture.append).not.toHaveBeenCalled();
  }
});
it("rejects conflicting same-key metadata and malformed terminal timestamps", async () => {
  const fixture = setup();
  await fixture.write(receipt);
  await expect(fixture.write({ ...receipt, endedAt: "2026-10-18T12:00:06.000Z" })).rejects.toThrow(
    "CONFLICT",
  );
  const malformed = setup();
  await expect(malformed.write({ ...receipt, endedAt: null })).rejects.toThrow("INVALID");
});
