// Adapted from Pairlet (MIT), https://github.com/heypandax/pairlet at 60c1b87,
// Copyright (c) 2026 cc-pocket authors. Licence: legal/licenses/pairlet-60c1b87-MIT.txt.
import { useEffect, useMemo, useState } from "react";
import { approvalArrivalGuard as guard } from "./model";

/** Where a card sits: on its own surface, or at a position in a list of cards. */
export type ApprovalPlace = { surface: string } | { list: string; index: number; count: number };

/**
 * A card in a list is held when another takes its position, counted from either end: a list can
 * hang from the top or the bottom, so answering or adding a card can move its neighbours under
 * the finger either way.
 */
function surfacesOf(place: ApprovalPlace): [string, string | null] {
  if ("surface" in place) return [place.surface, null];
  return [`${place.list}:top:${place.index}`, `${place.list}:end:${place.count - 1 - place.index}`];
}

function useSurface(surface: string | null, key: string | null): number {
  // Timed while rendering, so the card is never drawn live before its window is known.
  const armedAt = useMemo(() => (surface && key ? guard.show(surface, key) : 0), [surface, key]);
  useEffect(() => {
    if (!surface || !key) return;
    guard.show(surface, key);
    return () => guard.leave(surface, key);
  }, [surface, key]);
  return armedAt;
}

/** Whether the answers of the card showing `key` accept input yet. A null key guards nothing. */
export function useApprovalArmed(key: string | null, place: ApprovalPlace): boolean {
  const [first, second] = surfacesOf(place);
  const firstAt = useSurface(first, key);
  const secondAt = useSurface(second, key);
  const armedAt = Math.max(firstAt, secondAt);
  const [reached, setReached] = useState(0);
  const armed = guard.now() >= armedAt || reached >= armedAt;
  useEffect(() => {
    if (armed) return;
    const timer = setTimeout(() => setReached(armedAt), Math.max(0, armedAt - guard.now()));
    return () => clearTimeout(timer);
  }, [armed, armedAt]);
  return armed;
}
