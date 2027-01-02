/**
 * When the viewer covers the stream with the lock screen. It starts as soon as the
 * computer's daemon reports a lock, but the daemon and the relay are not trusted to
 * end it: after they report the screen unlocked, the cover stays until the elevated
 * service says so over its sealed channel, or the person asks for the screen back.
 */
export interface LockScreenState {
  /** The connection the facts came from; another one starts over. */
  client: unknown;
  reported: boolean;
  covered: boolean;
  confirmed: boolean;
}

export type LockScreenEvent =
  | { type: "status"; client: unknown; locked: boolean }
  | { type: "service"; unlocked: boolean }
  | { type: "return" };

export const INITIAL_LOCK_SCREEN: LockScreenState = {
  client: null,
  reported: false,
  covered: false,
  confirmed: false,
};

export function nextLockScreenState(
  state: LockScreenState,
  event: LockScreenEvent,
): LockScreenState {
  if (event.type === "return") return state.reported ? state : { ...state, covered: false };
  if (event.type === "service")
    return {
      ...state,
      confirmed: event.unlocked,
      covered: state.covered && !(event.unlocked && !state.reported),
    };
  const { client, locked } = event;
  if (state.client !== client)
    return { client, reported: locked, covered: locked, confirmed: false };
  // A new lock forgets what the service said about the one before it.
  const confirmed = locked && !state.reported ? false : state.confirmed;
  return { client, reported: locked, confirmed, covered: locked || (state.covered && !confirmed) };
}
