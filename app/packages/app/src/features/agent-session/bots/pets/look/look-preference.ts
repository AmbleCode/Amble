import { useMemo } from "react";
import { chooseBotLook, isSelectableBotLook, rawBotLook, useBotLookStore } from "../look-store";

/**
 * The global look as the roster and settings see it: read the computer's saved value, write a new
 * one. `look` is the raw saved string (or null), exactly as stored, so an id this build does not
 * draw stays as saved. The host-backed store (ADR-0175, rewritten) is the implementation; a test
 * can pass any object.
 */
export interface LookPreference {
  look: string | null;
  set(look: string): void;
}

/** The host-backed `LookPreference`: only a look this build can draw is ever written. */
export function useHostLookPreference(host: string | null): LookPreference {
  const look = useBotLookStore((state) => rawBotLook(state, host));
  return useMemo(
    () => ({
      look,
      set: (next: string) => {
        if (isSelectableBotLook(next)) chooseBotLook(next, host);
      },
    }),
    [look, host],
  );
}
