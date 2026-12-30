// One animated orb at a time. Every orb that wants to move asks for the lease; the largest one
// (the call panel's, then a header's, then a small avatar) holds it and the rest draw a still frame.
// Ties go to the orb that asked last. Pure store so a window never runs two shader loops.
import { useEffect, useId, useSyncExternalStore } from "react";

interface Claim {
  size: number;
  order: number;
}

const claims = new Map<string, Claim>();
const listeners = new Set<() => void>();
let counter = 0;
let holder: string | null = null;

function recompute(): void {
  let best: string | null = null;
  let bestClaim: Claim | null = null;
  for (const [id, claim] of claims) {
    if (
      !bestClaim ||
      claim.size > bestClaim.size ||
      (claim.size === bestClaim.size && claim.order > bestClaim.order)
    ) {
      best = id;
      bestClaim = claim;
    }
  }
  if (best === holder) return;
  holder = best;
  for (const listener of listeners) listener();
}

export function claimOrbLease(id: string, size: number): () => void {
  claims.set(id, { size, order: ++counter });
  recompute();
  return () => {
    claims.delete(id);
    recompute();
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getHolder(): string | null {
  return holder;
}

/** True while this orb is the one allowed to animate. */
export function useOrbLease(wantsToMove: boolean, size: number): boolean {
  const id = useId();
  useEffect(() => (wantsToMove ? claimOrbLease(id, size) : undefined), [id, wantsToMove, size]);
  const current = useSyncExternalStore(subscribe, getHolder, getHolder);
  return wantsToMove && current === id;
}

export function resetOrbLeaseForTest(): void {
  claims.clear();
  holder = null;
  counter = 0;
}
