import { useCallback, useEffect, useState, type RefObject } from "react";

export interface PendingReveal {
  testID: string;
  /** Present only for a search request; absent for an ordinary chip action. */
  requestId?: number;
}

/**
 * Owns a queued Appearance reveal. It applies the request only while it is still
 * current: a search-derived pending request is dropped as soon as its id no
 * longer matches the live intent (explicit navigation or a newer request
 * supersedes it), and a queued request never executes after blur. A request is
 * acknowledged only after it is actually applied.
 */
export function usePendingReveal({
  isFocused,
  isMounted,
  liveIntentId,
  resolveOffset,
  performReveal,
  onAcknowledge,
}: {
  isFocused: boolean;
  isMounted?: RefObject<boolean>;
  liveIntentId: number | undefined;
  resolveOffset: (testID: string) => number | null;
  performReveal: (testID: string, offset: number) => boolean;
  onAcknowledge: (requestId: number) => void;
}): {
  pending: PendingReveal | null;
  request: (testID: string, requestId?: number) => void;
} {
  const [pending, setPending] = useState<PendingReveal | null>(null);
  const request = useCallback((testID: string, requestId?: number) => {
    setPending({ testID, requestId });
  }, []);

  useEffect(() => {
    if (!pending) return;
    // A search-derived request is valid only while it is still the live request.
    // Explicit navigation or a newer request supersedes it before it applies.
    if (pending.requestId !== undefined && pending.requestId !== liveIntentId) {
      setPending(null);
      return;
    }
    if (!isFocused) return;
    if (isMounted && !isMounted.current) return;
    const offset = resolveOffset(pending.testID);
    if (offset === null) return;
    if (performReveal(pending.testID, offset)) {
      if (pending.requestId !== undefined) onAcknowledge(pending.requestId);
      setPending(null);
    }
  }, [isFocused, isMounted, liveIntentId, onAcknowledge, pending, performReveal, resolveOffset]);

  // A queued reveal must not execute after blur: drop it and release the matching
  // request so a still-focused owner can handle it.
  useEffect(() => {
    if (isFocused || !pending) return;
    if (pending.requestId !== undefined) onAcknowledge(pending.requestId);
    setPending(null);
  }, [isFocused, onAcknowledge, pending]);

  return { pending, request };
}
