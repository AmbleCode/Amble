// "New group" and a Bot's own way into it, shared by Home and the desktop's Bots list.
import { useCallback, useState } from "react";
import type { Dot } from "../model";
import { NewGroupSheet } from "./new-group-sheet";

/** Nothing while fewer than two Bots can be grouped. */
export function useGroupPicker(
  bots: readonly Dot[],
  startGroup: ((botIds: readonly string[]) => void) | undefined,
) {
  // Open with the Bot it was started from, "" for none; null is closed.
  const [from, setFrom] = useState<string | null>(null);
  const groupable = Boolean(startGroup) && bots.length > 1;
  const start = useCallback(() => setFrom(""), []);
  const close = useCallback(() => setFrom(null), []);
  return {
    start: groupable ? start : undefined,
    startWith: groupable ? setFrom : undefined,
    sheet:
      from !== null && startGroup ? (
        <NewGroupSheet bots={bots} first={from || null} start={startGroup} close={close} />
      ) : null,
  };
}
