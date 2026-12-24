import {
  encodeGamepadMessage,
  GAMEPAD_HOST_SLOTS,
  NEUTRAL_GAMEPAD_STATE,
  type GamepadState,
  type GamepadViewerMessage,
} from "@getpaseo/protocol/desktop-gamepad-channel";

/**
 * The host's end of the gamepad messages on a session's direct input channel.
 *
 * It owns the host-wide set of virtual pads (at most `GAMEPAD_HOST_SLOTS`, the
 * number XInput can show a game), maps each viewer's `(session, slot)` onto a
 * free pad, and re-checks the session's control authority for EVERY state
 * message exactly as keyboard and mouse input does. It holds no OS code: the
 * injector is an interface (`injector.ts`), so the Windows driver is the only
 * thing that is not exercised by tests.
 *
 * Inert until present: with an `available()` that is false, a probe gets no
 * answer, connect and state messages do nothing and no injector is created.
 */

/** One virtual Xbox 360 pad. Pad numbers are `0..GAMEPAD_HOST_SLOTS-1`. */
export interface GamepadInjector {
  /** True when the OS accepted a new pad. */
  plug(pad: number): boolean;
  update(pad: number, state: GamepadState): void;
  unplug(pad: number): void;
  /** Motor levels (0..255) the running game asked the pad for. */
  onRumble?(listener: (pad: number, low: number, high: number) => void): () => void;
  close(): void;
}

export interface GamepadHostLink {
  /** One message a session's viewer sent on the direct input channel. */
  message(sessionId: string, message: GamepadViewerMessage, send: (text: string) => void): void;
  /** The session ended, lost control or lost its peer: nothing outlives it. */
  end(sessionId: string): void;
  close(): void;
}

export interface GamepadHostLinkOptions {
  /** True only when the driver is installed and reachable. Never throws into the link. */
  available(): Promise<boolean>;
  /** Called once, when the first pad is plugged in. Null when the OS cannot do it. */
  createInjector(): GamepadInjector | null;
  /** The engine's live-control check, run for every state message. */
  authorized(sessionId: string): boolean;
  /** A reported rumble path exists. Controls what `gamepad-support` promises. */
  rumble?: boolean;
  /** Least time between two state applies for one pad; faster input keeps only the latest. */
  minIntervalMs?: number;
  nowMs?: () => number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

interface Pad {
  sessionId: string;
  slot: number;
  rumble: boolean;
  lastApplied: number;
  lastRumble: string;
  pending: GamepadState | null;
  timer: unknown;
}

const DEFAULT_MIN_INTERVAL_MS = 4;

export function createGamepadHostLink(options: GamepadHostLinkOptions): GamepadHostLink {
  const now = options.nowMs ?? Date.now;
  const minInterval = options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;
  const setTimer = options.setTimer ?? ((run, ms) => setTimeout(run, ms));
  const clearTimer = options.clearTimer ?? ((timer) => clearTimeout(timer as never));
  const pads: Array<Pad | null> = Array.from({ length: GAMEPAD_HOST_SLOTS }, () => null);
  const senders = new Map<string, (text: string) => void>();
  /** Sessions whose pads were sent neutral because authority lapsed. */
  const suspended = new Set<string>();
  const told = new Map<string, number>();
  let injector: GamepadInjector | null = null;
  let offRumble: (() => void) | undefined;
  let closed = false;

  const say = (sessionId: string, text: string) => {
    try {
      senders.get(sessionId)?.(text);
    } catch {
      // The channel belongs to the caller; a failed send means the viewer is gone.
    }
  };

  const padOf = (sessionId: string, slot: number): number =>
    pads.findIndex((pad) => pad?.sessionId === sessionId && pad.slot === slot);

  const cancelPending = (pad: Pad) => {
    if (pad.timer !== undefined) clearTimer(pad.timer);
    pad.timer = undefined;
    pad.pending = null;
  };

  const apply = (index: number, state: GamepadState) => {
    const pad = pads[index];
    if (!pad || !injector) return;
    pad.lastApplied = now();
    try {
      injector.update(index, state);
    } catch {
      // A driver failure must not take the session down; the next state retries.
    }
  };

  const drop = (index: number, tell: boolean) => {
    const pad = pads[index];
    if (!pad) return;
    cancelPending(pad);
    // Neutral first, so a game never keeps a button the person let go of.
    apply(index, NEUTRAL_GAMEPAD_STATE);
    try {
      injector?.unplug(index);
    } catch {
      // Already gone.
    }
    pads[index] = null;
    if (tell)
      say(pad.sessionId, encodeGamepadMessage({ type: "gamepad-released", slot: pad.slot }));
    if (pads.every((entry) => entry === null)) shutInjector();
  };

  const shutInjector = () => {
    offRumble?.();
    offRumble = undefined;
    try {
      injector?.close();
    } catch {
      // Closing cannot matter to anything still running.
    }
    injector = null;
  };

  const ensureInjector = (): GamepadInjector | null => {
    if (injector) return injector;
    try {
      injector = options.createInjector();
    } catch {
      injector = null;
    }
    if (injector?.onRumble)
      offRumble = injector.onRumble((index, low, high) => {
        const pad = pads[index];
        if (!pad?.rumble) return;
        const key = `${low}:${high}`;
        if (key === pad.lastRumble) return;
        pad.lastRumble = key;
        say(
          pad.sessionId,
          encodeGamepadMessage({ type: "gamepad-rumble", slot: pad.slot, low, high }),
        );
      });
    return injector;
  };

  /** Every pad this session holds goes neutral, once, while authority is missing. */
  const suspend = (sessionId: string) => {
    if (suspended.has(sessionId)) return;
    suspended.add(sessionId);
    pads.forEach((pad, index) => {
      if (pad?.sessionId !== sessionId) return;
      cancelPending(pad);
      apply(index, NEUTRAL_GAMEPAD_STATE);
    });
  };

  const submit = (index: number, state: GamepadState) => {
    const pad = pads[index];
    if (!pad) return;
    const wait = pad.lastApplied + minInterval - now();
    if (wait <= 0 && pad.timer === undefined) {
      apply(index, state);
      return;
    }
    // Faster than the pad can use: keep only the newest snapshot.
    pad.pending = state;
    if (pad.timer !== undefined) return;
    pad.timer = setTimer(
      () => {
        const current = pads[index];
        if (!current || current !== pad) return;
        current.timer = undefined;
        const next = current.pending;
        current.pending = null;
        if (!next) return;
        // Authority is asked again at the moment the state would be applied.
        if (!options.authorized(current.sessionId)) {
          suspend(current.sessionId);
          return;
        }
        apply(index, next);
      },
      Math.max(0, wait),
    );
  };

  return {
    message(sessionId, message, send) {
      if (closed) return;
      senders.set(sessionId, send);
      if (message.type === "gamepad-probe") {
        // Silence means "no gamepads here": a host without a driver answers nothing.
        void options.available().then(
          (ok) => {
            if (!ok || closed || !options.authorized(sessionId)) return undefined;
            say(
              sessionId,
              encodeGamepadMessage({
                type: "gamepad-support",
                available: true,
                slots: GAMEPAD_HOST_SLOTS,
                ...(options.rumble === true ? { rumble: true as const } : {}),
              }),
            );
            return undefined;
          },
          () => undefined,
        );
        return;
      }
      if (!options.authorized(sessionId)) {
        suspend(sessionId);
        return;
      }
      if (message.type === "gamepad-connect") {
        const existing = padOf(sessionId, message.slot);
        if (existing >= 0) {
          pads[existing]!.rumble = message.rumble === true;
          return;
        }
        const free = pads.findIndex((pad) => pad === null);
        const refuse = () =>
          say(sessionId, encodeGamepadMessage({ type: "gamepad-released", slot: message.slot }));
        if (free < 0) return refuse();
        const target = ensureInjector();
        let plugged = false;
        try {
          plugged = target?.plug(free) === true;
        } catch {
          plugged = false;
        }
        if (!plugged) {
          if (pads.every((pad) => pad === null)) shutInjector();
          return refuse();
        }
        suspended.delete(sessionId);
        pads[free] = {
          sessionId,
          slot: message.slot,
          rumble: message.rumble === true,
          lastApplied: 0,
          lastRumble: "0:0",
          pending: null,
          timer: undefined,
        };
        return;
      }
      const index = padOf(sessionId, message.slot);
      if (index < 0) {
        // The pad was dropped (lease lapse, replaced peer). Tell the viewer, at most once a second.
        if (message.type === "gamepad-state") {
          const key = `${sessionId}:${message.slot}`;
          const at = now();
          if (at - (told.get(key) ?? -Infinity) >= 1_000) {
            told.set(key, at);
            say(sessionId, encodeGamepadMessage({ type: "gamepad-released", slot: message.slot }));
          }
        }
        return;
      }
      if (message.type === "gamepad-disconnect") {
        drop(index, false);
        return;
      }
      if (message.type === "gamepad-state") {
        suspended.delete(sessionId);
        submit(index, message.state);
      }
    },
    end(sessionId) {
      suspended.delete(sessionId);
      for (const key of Array.from(told.keys()))
        if (key.startsWith(`${sessionId}:`)) told.delete(key);
      pads.forEach((pad, index) => {
        if (pad?.sessionId === sessionId) drop(index, false);
      });
      senders.delete(sessionId);
    },
    close() {
      closed = true;
      pads.forEach((_pad, index) => drop(index, false));
      senders.clear();
      suspended.clear();
      told.clear();
      shutInjector();
    },
  };
}
