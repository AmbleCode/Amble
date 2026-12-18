import type { ReactElement } from "react";
import { useApprovalArmed } from "@/features/safety/approval-arrival";

/** An approval in a shared list: `armed` is false just after it appears under the finger. */
export function ApprovalArrival({
  approvalId,
  index,
  count,
  children,
}: {
  approvalId: string;
  index: number;
  count: number;
  children: (armed: boolean) => ReactElement;
}): ReactElement {
  return children(
    useApprovalArmed(`bot-approval:${approvalId}`, { list: "bots-needs-you", index, count }),
  );
}
