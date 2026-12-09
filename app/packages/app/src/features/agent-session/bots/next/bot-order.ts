// Dragging a Bot among the others in the new Bots list. The order is the device's own Bots order
// (the saved `messageOrder` the current layout's board also keeps), so one drag is seen by both
// layouts. Pinned Bots stay above the rest, in the order they were pinned.
import { setMessageOrder } from "../actions";
import { boardEntries, boardEntryKeys } from "../board-list-model";
import { botsMessageRowKey, type DotsData } from "../model";

/**
 * The device's order after the listed Bots were dragged into `ids` order: they take, in turn, the
 * places the same Bots held in the saved order, so Bots, projects and Bots outside the group keep
 * theirs. A Bot this device does not list changes nothing.
 */
export function reorderBotsInDeviceOrder(data: DotsData, ids: readonly string[]): DotsData {
  const keys = boardEntryKeys(boardEntries(data));
  const next = [...new Set(ids)].map((id) => botsMessageRowKey("bot", id));
  const moved = new Set(next);
  const slots = keys.flatMap((key, index) => (moved.has(key) ? [index] : []));
  if (slots.length !== next.length) return data;
  const order = [...keys];
  for (const [index, slot] of slots.entries()) order[slot] = next[index];
  return setMessageOrder(data, order);
}
