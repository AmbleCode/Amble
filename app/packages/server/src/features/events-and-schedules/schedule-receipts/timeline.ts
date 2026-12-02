import type { ScheduleRunReceipt } from "../../../server/schedule/service.js";
import type { ScheduleReceiptPorts, ScheduleReceiptScope } from "./index.js";

export interface ScheduleReceiptTimelinePorts {
  authorize(receipt: ScheduleRunReceipt, original?: ScheduleReceiptScope): Promise<boolean>;
  loaded(agentId: string): boolean;
  /** The inert canonical metadata owner. Never substitute the provider-resume loader. */
  loadStoredHistory(agentId: string): Promise<unknown>;
  readCommitted(
    agentId: string,
  ): Promise<ReadonlyArray<{ item: { type: string; message?: string } }>>;
  append(
    agentId: string,
    item: { type: "notification"; level: "info" | "warning"; message: string },
  ): Promise<unknown>;
  /** Synchronous exact live agent/workspace/owner/principal fence at record time. */
  assertCurrent(receipt: ScheduleRunReceipt, original: ScheduleReceiptScope): void;
}

export function createScheduleReceiptTimeline(
  ports: ScheduleReceiptTimelinePorts,
): Pick<ScheduleReceiptPorts, "read" | "append"> {
  return {
    read: async (receipt) => {
      if (!(await ports.authorize(receipt))) throw new Error("SCHEDULE_RUN_RECEIPT_DENIED");
      if (!ports.loaded(receipt.agentId)) await ports.loadStoredHistory(receipt.agentId);
      if (!(await ports.authorize(receipt))) throw new Error("SCHEDULE_RUN_RECEIPT_DENIED");
      return ports.readCommitted(receipt.agentId);
    },
    append: async (receipt, item, original) => {
      if (!(await ports.authorize(receipt, original)))
        throw new Error("SCHEDULE_RUN_RECEIPT_DENIED");
      ports.assertCurrent(receipt, original);
      await ports.append(receipt.agentId, item);
      // appendTimelineItem acknowledges registry persistence before its async
      // timeline writer necessarily commits. Require the existing commit barrier.
      const rows = await ports.readCommitted(receipt.agentId);
      if (
        !rows.some((row) => row.item.type === "notification" && row.item.message === item.message)
      )
        throw new Error("SCHEDULE_RUN_RECEIPT_UNAVAILABLE");
      if (!(await ports.authorize(receipt, original)))
        throw new Error("SCHEDULE_RUN_RECEIPT_DENIED");
      ports.assertCurrent(receipt, original);
    },
  };
}
