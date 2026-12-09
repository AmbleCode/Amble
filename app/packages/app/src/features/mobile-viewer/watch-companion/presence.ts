/** How long one background eligibility answer is reused. */
export const WATCH_BACKGROUND_ACCESS_MS = 10_000;

export interface WatchPresencePorts {
  /** Amble is in front on this iPhone. */
  appActive(): boolean;
  /** The foreground access gate currently admits the app. */
  admitted(): boolean;
  /** The foreground access gate ended in a refusal. */
  refused(): boolean;
  /** Asks again while no screen is in front. */
  probe(): Promise<boolean>;
  now(): number;
}

/**
 * What the watch link may do right now. In front, the app's own access gate decides. Away from
 * the front that gate is paused, so a background check decides. It refuses every account Apple
 * puts under age rules, for reading and for actions alike.
 */
export function createWatchPresence(ports: WatchPresencePorts) {
  let checked: { at: number; allowed: boolean } | null = null;
  let pending: Promise<boolean> | null = null;
  let generation = 0;

  const phoneActive = () => ports.appActive() && ports.admitted();
  const permitted = () =>
    ports.appActive() ? ports.admitted() : !ports.refused() && checked?.allowed === true;
  const blocked = () => ports.refused() || (!ports.appActive() && checked?.allowed === false);

  function check(): Promise<boolean> {
    if (pending) return pending;
    const current = generation;
    pending = ports
      .probe()
      .catch(() => false)
      .then((allowed) => {
        // An answer that outlived a return to the front is discarded.
        if (current !== generation) return false;
        checked = { at: ports.now(), allowed };
        pending = null;
        return allowed;
      });
    return pending;
  }

  async function admit(fresh = false): Promise<boolean> {
    if (ports.appActive()) return ports.admitted() && !ports.refused();
    if (ports.refused()) return false;
    if (!fresh && checked && ports.now() - checked.at < WATCH_BACKGROUND_ACCESS_MS)
      return checked.allowed;
    return check();
  }

  return {
    phoneActive,
    permitted,
    blocked,
    admit,
    /** The app is in front again: forget the background answer. */
    reset() {
      generation += 1;
      checked = null;
      pending = null;
    },
  };
}
