import { expect, it, vi } from "vitest";
import { createScheduleReceiptTimeline } from "./index.js";
import type { ScheduleRunReceipt } from "../../../server/schedule/service.js";

const receipt: ScheduleRunReceipt = {
  scheduleId: "s",
  runId: "r",
  agentId: "a",
  workspaceId: "w",
  scheduledFor: "2026-10-18T00:00:00Z",
  startedAt: "2026-10-18T00:00:01Z",
  endedAt: null,
  status: "running",
  error: null,
};
const original = {
  workspaceId: "w",
  principalId: "owner",
  ownerKey: "original",
  active: true,
  foreignExecution: false,
};
const item = {
  type: "notification" as const,
  level: "info" as const,
  message: "Exact immutable marker",
};
function setup() {
  const ports = {
    authorize: vi.fn(async () => true),
    loaded: () => false,
    loadStoredHistory: vi.fn(async () => undefined),
    readCommitted: vi.fn(async () => [{ item }]),
    append: vi.fn(async () => undefined),
    assertCurrent: vi.fn(),
  };
  return { ports, timeline: createScheduleReceiptTimeline(ports) };
}
it("reads an unloaded persisted conversation through only the inert canonical history owner", async () => {
  const { ports, timeline } = setup();
  await expect(timeline.read(receipt)).resolves.toEqual([{ item }]);
  expect(ports.loadStoredHistory).toHaveBeenCalledExactlyOnceWith("a");
  expect(ports.readCommitted).toHaveBeenCalledExactlyOnceWith("a");
  expect(ports.append).not.toHaveBeenCalled();
});
it("does not acknowledge append before its exact row commits", async () => {
  const { ports, timeline } = setup();
  let committed!: (rows: Array<{ item: typeof item }>) => void;
  let entered!: () => void;
  const reading = new Promise<void>((resolve) => {
    entered = resolve;
  });
  ports.readCommitted.mockImplementationOnce(() => {
    entered();
    return new Promise((resolve) => {
      committed = resolve;
    });
  });
  let acknowledged = false;
  const pending = timeline.append(receipt, item, original).then(() => {
    acknowledged = true;
    return undefined;
  });
  await reading;
  expect(ports.append).toHaveBeenCalledOnce();
  expect(acknowledged).toBe(false);
  committed([{ item }]);
  await pending;
  expect(acknowledged).toBe(true);
});
it("propagates durable append failure or missing row without a dispatch/retry", async () => {
  const failed = setup();
  failed.ports.readCommitted.mockRejectedValueOnce(new Error("Durable write failed"));
  await expect(failed.timeline.append(receipt, item, original)).rejects.toThrow(
    "Durable write failed",
  );
  expect(failed.ports.append).toHaveBeenCalledOnce();
  const missing = setup();
  missing.ports.readCommitted.mockResolvedValueOnce([]);
  await expect(missing.timeline.append(receipt, item, original)).rejects.toThrow("UNAVAILABLE");
  expect(missing.ports.append).toHaveBeenCalledOnce();
});
it("carries original identity through a late authority await and synchronously denies replacement", async () => {
  const { ports, timeline } = setup();
  ports.assertCurrent.mockImplementation(() => {
    throw new Error("SCHEDULE_RUN_RECEIPT_DENIED");
  });
  await expect(timeline.append(receipt, item, original)).rejects.toThrow("DENIED");
  expect(ports.authorize).toHaveBeenCalledWith(receipt, original);
  expect(ports.assertCurrent).toHaveBeenCalledWith(receipt, original);
  expect(ports.append).not.toHaveBeenCalled();
});
it("rechecks authority after history loading and after durable acknowledgement", async () => {
  const read = setup();
  read.ports.authorize.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(read.timeline.read(receipt)).rejects.toThrow("DENIED");
  expect(read.ports.readCommitted).not.toHaveBeenCalled();
  const append = setup();
  append.ports.authorize.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(append.timeline.append(receipt, item, original)).rejects.toThrow("DENIED");
  expect(append.ports.append).toHaveBeenCalledOnce();
});
