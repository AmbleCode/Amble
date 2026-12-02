export interface NativeNotificationResponse {
  notification: { date: number; request: { identifier: string } };
  actionIdentifier: string;
}

type ResponseDiagnostic =
  | "NOTIFICATION_RESPONSE_READ_UNAVAILABLE"
  | "NOTIFICATION_RESPONSE_CLEAR_UNAVAILABLE"
  | "NOTIFICATION_RESPONSE_HANDLE_UNAVAILABLE";

function responseKey(response: NativeNotificationResponse): string {
  return JSON.stringify([
    response.notification.request.identifier,
    response.notification.date,
    response.actionIdentifier,
  ]);
}

/** Own the native listener and retire startup/action callbacks when its route owner leaves. */
export function bindNativeNotificationResponses<Response extends NativeNotificationResponse>(deps: {
  subscribe: (receive: (response: Response) => void) => { remove(): void };
  readInitial: () => Promise<Response | null>;
  peekLast: () => Response | null;
  clearLast: () => void;
  handle: (response: Response, isCurrent: () => boolean) => void;
  onError: (code: ResponseDiagnostic) => void;
}): () => void {
  let disposed = false;
  let lastHandledKey: string | null = null;
  let revision = 0;

  const receive = (response: Response) => {
    if (disposed) return;
    const key = responseKey(response);
    if (lastHandledKey !== key) {
      const previous = lastHandledKey;
      lastHandledKey = key;
      revision += 1;
      try {
        deps.handle(response, () => !disposed && lastHandledKey === key);
      } catch {
        lastHandledKey = previous;
        deps.onError("NOTIFICATION_RESPONSE_HANDLE_UNAVAILABLE");
        return;
      }
    }
    // Expo retains this response until explicitly cleared, including across a
    // router remount. Consume only this tap; a newer pending tap keeps its cache.
    let cached: Response | null;
    try {
      cached = deps.peekLast();
    } catch {
      deps.onError("NOTIFICATION_RESPONSE_READ_UNAVAILABLE");
      return;
    }
    if (cached && responseKey(cached) === key) {
      try {
        deps.clearLast();
      } catch {
        deps.onError("NOTIFICATION_RESPONSE_CLEAR_UNAVAILABLE");
      }
    }
  };

  const subscription = deps.subscribe(receive);
  const initialRevision = revision;
  void (async () => {
    try {
      const response = await deps.readInitial();
      if (!disposed && revision === initialRevision && response) receive(response);
    } catch {
      if (!disposed) deps.onError("NOTIFICATION_RESPONSE_READ_UNAVAILABLE");
    }
  })();
  return () => {
    disposed = true;
    subscription.remove();
  };
}
