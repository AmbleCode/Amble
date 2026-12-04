// Stands in for the check-in rows. Amble's check-ins are routines that report in their chats, and
// running work shows as each Bot's activity, so Needs you lists no check-in items and no waiting
// tasks: there are no rows to draw, and Start and Hide go to the check-in seams, which refuse.
import { type CheckInItem, ORGANIZATION_ID, type Task } from "./api";
import { dismissCheckInItem, workOnCheckInItem } from "./api/generated/check-ins/check-ins";

export async function startItem(item: CheckInItem): Promise<void> {
  await workOnCheckInItem(ORGANIZATION_ID, item.id);
}

export async function hideItem(item: CheckInItem): Promise<void> {
  await dismissCheckInItem(ORGANIZATION_ID, item.id);
}

export function ItemRow(_props: {
  item: CheckInItem;
  botName: string;
  seed?: string;
  busy: string;
  onStart: () => void;
  onHide: () => void;
  className?: string;
}): null {
  return null;
}

export function TaskRow(_props: { task: Task; botName: string; seed: string }): null {
  return null;
}
