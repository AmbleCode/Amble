import { useEffect, useRef, useState } from "react";
import type { PetState } from "./pet-sheet";
import { bubbleLine } from "./pet-state";

/**
 * What a pet says and when it celebrates, from the bot's state alone: a short bubble line while
 * working, waiting, failed or just finished (none at rest), and a counter that ticks up for each
 * clean finish so a star burst can play once per finish.
 */
export function usePetBeats(state: PetState): { line: string | null; burst: number } {
  const [line, setLine] = useState<string | null>(null);
  const lastLine = useRef("");
  useEffect(() => {
    const next = bubbleLine(state, lastLine.current);
    lastLine.current = next ?? "";
    setLine(next);
  }, [state]);
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    if (state === "wave") setBurst((count) => count + 1);
  }, [state]);
  return { line, burst };
}
