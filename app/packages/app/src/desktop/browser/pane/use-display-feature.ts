import { useEffect } from "react";
import { getDesktopHost } from "@/desktop/host";
import type { FoldLayout } from "@/features/app-development/app-preview";

const RETRY_DELAY_MS = 250;
const MAX_ATTEMPTS = 8;

let lastDisplayFeatureSend: Promise<unknown> = Promise.resolve();

/** Resolves once the latest split-display request has reached the desktop host. */
export function whenDisplayFeatureSettled(): Promise<unknown> {
  return lastDisplayFeatureSend;
}

/**
 * Applies a split-display fold to the browser's page so apps can read it through viewport-segment
 * CSS and `visualViewport.segments`. Cleared when the fold goes away. An older desktop host has no
 * bridge method; the overlay still shows and only the page-visible emulation is missing.
 */
export function useDisplayFeature({
  browserId,
  layout,
  viewport,
  guestReadyRevision,
  enabled,
}: {
  browserId: string;
  layout: FoldLayout | null;
  viewport: { width: number; height: number } | null;
  guestReadyRevision: number;
  enabled: boolean;
}): void {
  const feature = layout && viewport && enabled ? layout.displayFeature : null;
  const width = viewport?.width ?? 0;
  const height = viewport?.height ?? 0;
  const orientation = feature?.orientation ?? null;
  const offset = feature?.offset ?? 0;
  const maskLength = feature?.maskLength ?? 0;
  useEffect(() => {
    const send = getDesktopHost()?.browser?.setDisplayFeature;
    if (typeof send !== "function") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const apply = (attempt: number) => {
      const request = {
        browserId,
        feature: orientation ? { width, height, orientation, offset, maskLength } : null,
      };
      const pending = send(request);
      lastDisplayFeatureSend = pending.catch(() => undefined);
      pending
        .then((result) => {
          // The guest registers with the desktop host after it attaches; retry briefly until then.
          const notYet = result?.ok === false && result.code === "browser_not_found";
          if (!cancelled && notYet && attempt < MAX_ATTEMPTS) {
            timer = setTimeout(() => apply(attempt + 1), RETRY_DELAY_MS);
          }
          return result;
        })
        .catch((error) => console.error("[browser-webview] display feature failed", error));
    };
    apply(1);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [browserId, orientation, offset, maskLength, width, height, guestReadyRevision]);
}
