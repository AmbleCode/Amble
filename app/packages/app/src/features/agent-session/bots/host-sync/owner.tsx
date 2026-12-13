import { useEffect, useRef, useSyncExternalStore } from "react";
import type { DotsRepository } from "../repository";
import { BotsHostLinks } from "./runner";

// Every layout that wants the Bots list kept in step between computers mounts this, not the
// runner. Only the first one mounted runs the sync, so two layouts present at once never link
// the same computer twice; when it leaves, the next one takes over.
const claims: symbol[] = [];
const listeners = new Set<() => void>();

function publish() {
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const read = (): symbol | null => claims[0] ?? null;

/** How many layouts are asking to run the sync (only the first of them runs it). */
export function hostSyncClaimCount(): number {
  return claims.length;
}

export function BotsHostSyncOwner({ repository }: { repository: DotsRepository }) {
  const mine = useRef<symbol | null>(null);
  if (!mine.current) mine.current = Symbol("bots-host-sync");
  const claim = mine.current;
  useEffect(() => {
    claims.push(claim);
    publish();
    return () => {
      claims.splice(claims.indexOf(claim), 1);
      publish();
    };
  }, [claim]);
  const current = useSyncExternalStore(subscribe, read, read);
  return current === claim ? <BotsHostLinks repository={repository} /> : null;
}
