// Dragging a Bot among the others, in the Bots list or on the Home tiles. The order is the device's own Bots order
// (the saved `messageOrder` older releases also keep), so one drag is seen by both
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

/** The Home tiles' order: the dragged order once the device has saved one, else as given. */
export function inDeviceOrder<Bot extends { id: string }>(
  data: DotsData,
  bots: readonly Bot[],
): readonly Bot[] {
  if (!data.messageOrder?.length) return bots;
  const places = new Map(boardEntryKeys(boardEntries(data)).map((key, index) => [key, index]));
  const placeOf = (bot: Bot) => places.get(botsMessageRowKey("bot", bot.id)) ?? places.size;
  return [...bots].sort((a, b) => placeOf(a) - placeOf(b));
}

/** The device's order after `source` was let go beside `target`, among the `shown` Bots. */
export function moveBotBeside(
  data: DotsData,
  shown: readonly string[],
  source: string,
  target: string,
  place: "before" | "after",
): DotsData {
  if (source === target || !shown.includes(source) || !shown.includes(target)) return data;
  const ids = shown.filter((id) => id !== source);
  ids.splice(ids.indexOf(target) + (place === "after" ? 1 : 0), 0, source);
  return reorderBotsInDeviceOrder(data, ids);
}
