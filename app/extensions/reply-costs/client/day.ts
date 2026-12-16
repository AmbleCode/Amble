/*
 * Adapted from client/range.ts in stv1024/token-ledger (MIT), Copyright (c) 2026 TokenLedger
 * contributors. Modified by Amble Contributors; see THIRD_PARTY_NOTICES.md.
 */
import { useEffect, useState } from "react";

export function startOfToday(now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
}

/** Rolls over at local midnight. A minute poll also survives sleep and DST changes. */
export function useStartOfToday(): string {
  const [start, setStart] = useState(startOfToday);
  useEffect(() => {
    const timer = setInterval(() => setStart(startOfToday()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return start;
}
