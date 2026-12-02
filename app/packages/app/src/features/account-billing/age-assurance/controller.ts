import { parseAgeAccessState, type AgeAccessState, type AgeAssuranceBridge } from "./contracts";

const AGE_ASSURANCE_CHECK_TIMEOUT_MS = 10_000;

/** Owns foreground refresh, duplicate admission and stale-response retirement. */
export function createAgeAssuranceController(
  bridge: AgeAssuranceBridge,
  { checkTimeoutMs = AGE_ASSURANCE_CHECK_TIMEOUT_MS }: { checkTimeoutMs?: number } = {},
) {
  let state: AgeAccessState = "checking";
  let generation = 0;
  let disposed = false;
  let pending: Promise<void> | null = null;
  let retirePending: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const publish = (next: AgeAccessState) => {
    if (disposed || next === state) return;
    state = next;
    listeners.forEach((listener) => listener());
  };
  const run = (operation: () => Promise<{ status: string }>, timeoutMs?: number) => {
    if (disposed) return Promise.resolve();
    if (pending) return pending;
    const current = ++generation;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let complete!: () => void;
    const attempt = new Promise<void>((resolve) => {
      complete = resolve;
    });
    const finish = (next?: AgeAccessState) => {
      // A timeout retires this attempt; late native success cannot admit the app.
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      if (pending === attempt) {
        pending = null;
        retirePending = undefined;
      }
      if (!disposed && generation === current && next !== undefined) publish(next);
      complete();
    };
    pending = attempt;
    retirePending = () => finish();
    if (timeoutMs !== undefined) timer = setTimeout(() => finish("unavailable"), timeoutMs);
    publish("checking");
    void Promise.resolve()
      .then(() => (settled ? undefined : operation()))
      .then(
        (result) => finish(parseAgeAccessState(result)),
        () => finish("unavailable"),
      );
    return attempt;
  };
  const refresh = () => run(() => bridge.checkAccess(), checkTimeoutMs);
  let unsubscribe: (() => void) | undefined;
  const changed = () => {
    // An approval notification is only a signal to recheck native authority.
    const current = generation;
    if (pending)
      void pending.then(() => (!disposed && generation === current ? refresh() : undefined));
    else void refresh();
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh,
    start() {
      disposed = false;
      unsubscribe?.();
      unsubscribe = bridge.subscribe?.(changed);
    },
    requestConsent: () => run(() => bridge.requestConsent()),
    suspend() {
      ++generation;
      // Allow a fresh foreground check; the retired operation cannot change state.
      retirePending?.();
      publish("checking");
    },
    dispose() {
      disposed = true;
      ++generation;
      retirePending?.();
      unsubscribe?.();
      listeners.clear();
    },
  };
}
