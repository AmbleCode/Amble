// What a Bot's tile on Home says at a glance: one dot for a state that needs the person or is
// happening now, and nothing for a Bot at rest. The words go to the screen reader and the menu.
import type { HubItem } from "./hub-model";
import type { BotRowFacts } from "./row-facts-model";

export type TileSignal = "approval" | "failed" | "offline" | "working" | "limit" | "done" | null;

/** The note `botStatusOf` gives a Bot whose computer cannot be reached. */
const OFFLINE_NOTE = "Offline";

export function tileSignal(
  item: Pick<HubItem, "reason" | "status">,
  facts?: Pick<BotRowFacts, "budgetStop" | "cost">,
): TileSignal {
  if (item.reason === "approval") return "approval";
  if (item.reason === "failed") return "failed";
  if (item.status?.note === OFFLINE_NOTE) return "offline";
  if (item.reason === "working") return "working";
  if (facts?.budgetStop || facts?.cost?.overWarning) return "limit";
  return item.status?.bucket === "attention" ? "done" : null;
}

export interface TileRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The Bot whose tile holds the point, never the one in hand (it may be drawn twice). */
export function tileAt(
  rects: Iterable<TileRect>,
  point: { x: number; y: number },
  except: string,
): string | null {
  for (const rect of rects) {
    if (rect.id === except) continue;
    const inside =
      point.x >= rect.x &&
      point.x <= rect.x + rect.width &&
      point.y >= rect.y &&
      point.y <= rect.y + rect.height;
    if (inside) return rect.id;
  }
  return null;
}

/** Where a tile in hand is let go on another: on it, or beside it to move it there. */
export type DropPlace = "on" | "before" | "after";

/** The outer quarter of each side of a tile is "beside"; the middle half is "on". */
export function dropPlace(rect: TileRect, x: number): DropPlace {
  if (x < rect.x + rect.width / 4) return "before";
  return x > rect.x + (rect.width * 3) / 4 ? "after" : "on";
}
