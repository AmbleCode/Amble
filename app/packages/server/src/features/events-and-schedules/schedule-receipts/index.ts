import type { ScheduleRunReceipt } from "../../../server/schedule/service.js";
export { createScheduleReceiptTimeline, type ScheduleReceiptTimelinePorts } from "./timeline.js";

export interface ScheduleReceiptScope {
  workspaceId: string | null;
  ownerKey: string;
  principalId: string | null;
  active: boolean;
  foreignExecution: boolean;
}
export interface ScheduleReceiptPorts {
  scope(agentId: string): Promise<ScheduleReceiptScope | null>;
  allowed(scope: ScheduleReceiptScope): Promise<boolean>;
  workspaceCurrent(workspaceId: string): Promise<boolean>;
  /** Existing canonical metadata/history owner only, never native/provider initialization. */
  read(
    receipt: ScheduleRunReceipt,
  ): Promise<ReadonlyArray<{ item: { type: string; message?: string } }>>;
  append(
    receipt: ScheduleRunReceipt,
    item: { type: "notification"; level: "info" | "warning"; message: string },
    original: ScheduleReceiptScope,
  ): Promise<unknown>;
}

export function createScheduleReceiptAuthority(
  ports: Pick<ScheduleReceiptPorts, "scope" | "allowed" | "workspaceCurrent">,
) {
  return async (receipt: ScheduleRunReceipt, expected?: ScheduleReceiptScope) => {
    const original = await ports.scope(receipt.agentId);
    if (
      !original?.active ||
      original.foreignExecution ||
      original.workspaceId !== receipt.workspaceId ||
      (expected &&
        (original.ownerKey !== expected.ownerKey ||
          original.principalId !== expected.principalId)) ||
      !(await ports.allowed(original))
    )
      return false;
    if (receipt.workspaceId && !(await ports.workspaceCurrent(receipt.workspaceId))) return false;
    const latest = await ports.scope(receipt.agentId);
    return (
      !!latest &&
      latest.active &&
      !latest.foreignExecution &&
      latest.workspaceId === original.workspaceId &&
      latest.ownerKey === original.ownerKey &&
      latest.principalId === original.principalId &&
      (await ports.allowed(latest))
    );
  };
}

/** Durable canonical notifications, deduplicated against committed timeline rows. No prompt is sent. */
export function createScheduleReceiptWriter(ports: ScheduleReceiptPorts) {
  const authorize = createScheduleReceiptAuthority(ports);
  let tail: Promise<unknown> = Promise.resolve();
  const validate = (receipt: ScheduleRunReceipt) => {
    const start = Date.parse(receipt.startedAt);
    const end = receipt.endedAt === null ? null : Date.parse(receipt.endedAt);
    if (
      ![receipt.scheduleId, receipt.runId, receipt.agentId].every((value) =>
        /^[a-zA-Z0-9_-]{1,160}$/.test(value),
      ) ||
      !Number.isFinite(start) ||
      !Number.isFinite(Date.parse(receipt.scheduledFor)) ||
      !["running", "succeeded", "failed"].includes(receipt.status) ||
      (receipt.status === "running"
        ? end !== null
        : end === null || !Number.isFinite(end) || end < start)
    )
      throw new Error("SCHEDULE_RUN_RECEIPT_INVALID");
    return { start, end };
  };
  const write = async (receipt: ScheduleRunReceipt, original: ScheduleReceiptScope) => {
    const { start, end } = validate(receipt);
    const marker = `[schedule-run:${receipt.scheduleId}:${receipt.runId}:${receipt.status}]`;
    const started = new Date(start).toISOString();
    const message =
      receipt.status === "running"
        ? `Scheduled run recorded ${started}; due ${new Date(receipt.scheduledFor).toISOString()}. Provider acceptance is not implied. Details: this conversation's scheduled tasks. ${marker}`
        : `Scheduled run ${receipt.status === "failed" && receipt.error === "Daemon restarted before the scheduled run completed" ? "interrupted by host restart" : receipt.status} ${new Date(end!).toISOString()}; started ${started}; duration ${Math.floor((end! - start) / 1000)}s. Review saved run details before retrying. ${marker}`;
    if (!(await authorize(receipt, original))) throw new Error("SCHEDULE_RUN_RECEIPT_DENIED");
    const rows = await ports.read(receipt);
    if (!(await authorize(receipt, original))) throw new Error("SCHEDULE_RUN_RECEIPT_DENIED");
    const old = rows.find(
      (row) => row.item.type === "notification" && row.item.message?.endsWith(marker),
    );
    if (old) {
      if (old.item.message !== message) throw new Error("SCHEDULE_RUN_RECEIPT_CONFLICT");
      return;
    }
    await ports.append(
      receipt,
      { type: "notification", level: receipt.status === "failed" ? "warning" : "info", message },
      original,
    );
  };
  return (input: ScheduleRunReceipt): Promise<void> => {
    const receipt = Object.freeze({ ...input });
    const operation = tail.then(async () => {
      validate(receipt);
      const original = await ports.scope(receipt.agentId);
      if (!original) throw new Error("SCHEDULE_RUN_RECEIPT_DENIED");
      // A previously unavailable start receipt is reconstructible from the same
      // committed run. It remains metadata, never a second provider dispatch.
      if (receipt.status !== "running")
        await write({ ...receipt, status: "running", endedAt: null, error: null }, original);
      await write(receipt, original);
      return undefined;
    });
    tail = operation.catch(() => undefined);
    return operation;
  };
}
