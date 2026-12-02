import { useEffect, useState } from "react";
import type { RemoteViewingDenial } from "./classify";
import { detectRemoteViewingDenial, type RemoteViewingDenialRequest } from "./facts";
import { useRemoteViewingNotice } from "./notice-store";

/**
 * For paths that can only show a toast: detect, and when the allowance is why, show the
 * notice. Resolves the denial so the caller can skip its generic message; null otherwise.
 */
export async function reportRemoteViewingDenial(
  request: RemoteViewingDenialRequest,
): Promise<RemoteViewingDenial | null> {
  const denial = await detectRemoteViewingDenial(request);
  if (denial) useRemoteViewingNotice.getState().show(denial);
  return denial;
}

/** Show the notice when the allowance is why; otherwise run the caller's own reporting. */
export async function reportOrFallback(
  request: RemoteViewingDenialRequest,
  fallback: () => void,
): Promise<void> {
  const denial = await reportRemoteViewingDenial(request);
  if (!denial) fallback();
}

/**
 * For surfaces that render the failure in place. Null while unresolved and for every
 * failure that is not the allowance, so the surface keeps its own text until proven.
 */
export function useRemoteViewingDenial(
  request: RemoteViewingDenialRequest | null,
): RemoteViewingDenial | null {
  const [resolved, setResolved] = useState<{ key: string; denial: RemoteViewingDenial } | null>(
    null,
  );
  const key = request
    ? `${request.surface}|${request.code}|${request.serverId ?? ""}|${request.hostReason ?? ""}`
    : null;
  useEffect(() => {
    if (!request || !key) return;
    let current = true;
    void (async () => {
      const denial = await detectRemoteViewingDenial(request);
      if (current && denial) setResolved({ key, denial });
    })();
    return () => {
      current = false;
    };
    // `request` is keyed by `key`; its identity may change on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return resolved && resolved.key === key ? resolved.denial : null;
}
