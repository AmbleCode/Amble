import type { ViewFocusRegion } from "@getpaseo/protocol/browser-automation/view-focus";

/** An acknowledgement from the exact current page is required before reporting success. */
let bridgeSequence = 0;
export function createNativeViewFocusBridge(inject: (script: string) => void) {
  const bridgeId = ++bridgeSequence;
  let next = 0;
  let disposed = false;
  const pending = new Map<
    string,
    { finish(scale: number | null): void; timer: ReturnType<typeof setTimeout> }
  >();
  const receive = (requestId: string, scale: number | null) => {
    const request = pending.get(requestId);
    if (!request) return;
    pending.delete(requestId);
    clearTimeout(request.timer);
    request.finish(scale);
  };
  return {
    receive,
    focus(region: ViewFocusRegion): Promise<{ scale?: number }> {
      if (disposed) return Promise.reject(new Error("Desktop view ended."));
      const requestId = `view-focus-${bridgeId}-${++next}`;
      return new Promise((resolve, reject) => {
        pending.set(requestId, {
          timer: setTimeout(() => receive(requestId, null), 3000),
          finish: (scale) => {
            if (scale == null) {
              reject(new Error("Desktop focus was not confirmed. Try again when video is ready."));
              return;
            }
            resolve({ scale });
          },
        });
        try {
          inject(
            `window.ambleFocusDesktopRegion(${JSON.stringify(requestId)}, ${JSON.stringify(region)}); true;`,
          );
        } catch {
          receive(requestId, null);
        }
      });
    },
    dispose() {
      disposed = true;
      for (const id of pending.keys()) receive(id, null);
    },
  };
}
