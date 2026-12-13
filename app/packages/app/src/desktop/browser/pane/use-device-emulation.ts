import { useEffect, useRef } from "react";
import { getDesktopHost } from "@/desktop/host";
import { whenDisplayFeatureSettled } from "./use-display-feature";

const RETRY_DELAY_MS = 250;
const MAX_ATTEMPTS = 8;

/**
 * Keeps the page's device emulation (pixel ratio, touch, user agent) in step with the tab's
 * chosen device preset. It is re-sent when the guest re-attaches and when the content size
 * changes, and cleared when the preset goes away. A split-display fold owns the viewport metrics
 * while it is shown, so emulation then clears only touch and the user agent. An older desktop
 * host has no bridge method; the viewport still resizes and only the emulation is missing.
 */
export function useDeviceEmulation({
  browserId,
  deviceId,
  viewport,
  guestReadyRevision,
  enabled,
  foldActive,
}: {
  browserId: string;
  deviceId: string | null;
  viewport: { width: number; height: number } | null;
  guestReadyRevision: number;
  enabled: boolean;
  foldActive: boolean;
}): void {
  const device = enabled && !foldActive && viewport ? deviceId : null;
  const width = viewport?.width ?? 0;
  const height = viewport?.height ?? 0;
  const appliedRef = useRef(false);
  useEffect(() => {
    const send = getDesktopHost()?.browser?.setDeviceEmulation;
    if (typeof send !== "function") return;
    if (device === null && !appliedRef.current) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const apply = (attempt: number) => {
      // Split-display requests are sent first when the fold ends, so emulation lands after them.
      void whenDisplayFeatureSettled()
        .then(() =>
          send({
            browserId,
            device,
            // Dimensions are only meaningful with a device; a clear still needs valid numbers.
            width: Math.max(160, width),
            height: Math.max(160, height),
            ...(device === null && foldActive ? { keepMetrics: true } : {}),
          }),
        )
        .then((result) => {
          // The guest registers with the desktop host after it attaches; retry briefly until then.
          const notYet = result?.ok === false && result.code === "browser_not_found";
          if (!cancelled && notYet && attempt < MAX_ATTEMPTS) {
            timer = setTimeout(() => apply(attempt + 1), RETRY_DELAY_MS);
            return result;
          }
          if (result?.ok) appliedRef.current = device !== null;
          return result;
        })
        .catch((error) => console.error("[browser-webview] device emulation failed", error));
    };
    apply(1);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [browserId, device, width, height, guestReadyRevision, foldActive]);
}
