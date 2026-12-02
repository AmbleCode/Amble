/**
 * Reopens the owner LAN listener after its network comes back.
 *
 * The listener closes itself when its selected address disappears (sleep, Wi-Fi off, cable out),
 * and a host can start before its network is up. Without this, the LAN door stayed shut until
 * the next host restart, so a host with the relay unavailable was unreachable even from the same
 * network. Order of paths is unchanged: LAN, then overlay, then relay.
 *
 * `selection()` is the settings owner's check. It returns null when the owner withdrew or turned
 * LAN off (stop trying) and throws while the selected address is absent (keep waiting).
 */
export interface OwnerLanRearmInput {
  selection: () => unknown;
  /** Bind again. Resolves true when a listener is running. */
  start: () => Promise<boolean>;
  intervalMs?: number;
  onRearmed?: () => void;
}

export interface OwnerLanRearm {
  /** Wait for the network and bind again. Repeated calls while waiting are ignored. */
  schedule(): void;
  dispose(): void;
}

export const OWNER_LAN_REARM_INTERVAL_MS = 5_000;

export function createOwnerLanRearm(input: OwnerLanRearmInput): OwnerLanRearm {
  let timer: ReturnType<typeof setInterval> | undefined;
  let disposed = false;
  let starting = false;
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = undefined;
  };
  const tick = async () => {
    if (disposed || starting) return;
    let selected: unknown;
    try {
      selected = input.selection();
    } catch {
      return; // Address still absent; keep waiting.
    }
    if (!selected) {
      stop(); // Withdrawn or turned off: the owner's choice wins.
      return;
    }
    starting = true;
    stop();
    let started = false;
    try {
      started = await input.start();
    } catch {
      started = false;
    } finally {
      starting = false;
    }
    if (disposed) return;
    if (started) input.onRearmed?.();
    else schedule();
  };
  function schedule() {
    if (disposed || timer || starting) return;
    timer = setInterval(() => void tick(), input.intervalMs ?? OWNER_LAN_REARM_INTERVAL_MS);
    timer.unref?.();
  }
  return {
    schedule,
    dispose() {
      disposed = true;
      stop();
    },
  };
}
