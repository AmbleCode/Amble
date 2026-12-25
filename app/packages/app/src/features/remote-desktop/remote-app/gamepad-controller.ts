import {
  encodeGamepadMessage,
  GAMEPAD_BUTTON,
  GAMEPAD_HOST_SLOTS,
  GAMEPAD_RUMBLE_MAX_MS,
  NEUTRAL_GAMEPAD_STATE,
  type GamepadHostMessage,
  type GamepadState,
  type GamepadViewerMessage,
} from "@getpaseo/protocol/desktop-gamepad-channel";

/**
 * Viewer side of gamepad passthrough (ADR-0450, tier 1).
 *
 * Source: the browser Gamepad API and its "standard" mapping. A pad that does
 * not report that mapping is ignored: there is no remapping table here, so no
 * SDL_GameControllerDB data is used. Values are sent raw (no deadzone): the
 * game or the host decides what is noise.
 *
 * It sends nothing until the host has answered a probe, nothing while the
 * toggle is off, and nothing while the viewer is not admitted (unfocused,
 * hidden, view-only, ended): leaving that state sends one disconnect per pad,
 * which makes the host release every button.
 */

export interface GamepadLike {
  index: number;
  connected: boolean;
  mapping: string;
  buttons: ReadonlyArray<{ pressed: boolean; value: number }>;
  axes: readonly number[];
  vibrationActuator?: {
    playEffect(
      type: "dual-rumble",
      params: {
        startDelay: number;
        duration: number;
        weakMagnitude: number;
        strongMagnitude: number;
      },
    ): Promise<unknown>;
    reset(): Promise<unknown>;
  } | null;
}

export interface GamepadController {
  /** Starts probing the host. Safe to call once per session. */
  start(): void;
  /** A message the host sent on the direct channel. */
  handleHost(message: GamepadHostMessage): void;
  /** True once the host answered a probe. The Settings item is shown only then. */
  supported(): boolean;
  onSupportChange(listener: (supported: boolean) => void): () => void;
  /** Re-reads `enabled` and `admitted` now, after the caller's state changed. */
  refresh(): void;
  stop(): void;
}

export interface GamepadControllerOptions {
  /** One serialized message on the direct input channel. False when it is not open. */
  send(text: string): boolean;
  getGamepads(): ReadonlyArray<GamepadLike | null>;
  /** The Settings toggle. Default off. */
  enabled(): boolean;
  /** Focused, visible, controlling (not view-only), live. Read every poll. */
  admitted(): boolean;
  pollMs?: number;
  /** An unchanged state is sent again this often, so a host that went neutral recovers. */
  repeatMs?: number;
  probeMs?: number;
  probeAttempts?: number;
  retryAfterReleaseMs?: number;
  nowMs?: () => number;
  setInterval?: (run: () => void, ms: number) => unknown;
  clearInterval?: (handle: unknown) => void;
}

const MIN_POLL_MS = 4;
const STANDARD_BUTTONS: ReadonlyArray<[index: number, bit: number]> = [
  [0, GAMEPAD_BUTTON.a],
  [1, GAMEPAD_BUTTON.b],
  [2, GAMEPAD_BUTTON.x],
  [3, GAMEPAD_BUTTON.y],
  [4, GAMEPAD_BUTTON.leftShoulder],
  [5, GAMEPAD_BUTTON.rightShoulder],
  [8, GAMEPAD_BUTTON.back],
  [9, GAMEPAD_BUTTON.start],
  [10, GAMEPAD_BUTTON.leftStick],
  [11, GAMEPAD_BUTTON.rightStick],
  [12, GAMEPAD_BUTTON.dpadUp],
  [13, GAMEPAD_BUTTON.dpadDown],
  [14, GAMEPAD_BUTTON.dpadLeft],
  [15, GAMEPAD_BUTTON.dpadRight],
  [16, GAMEPAD_BUTTON.guide],
];

const clamp = (value: number, min: number, max: number): number =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : 0;

/** Standard-mapping pad to wire state, or null when the pad is not standard. */
export function gamepadToState(pad: GamepadLike): GamepadState | null {
  if (pad.mapping !== "standard" || pad.buttons.length < 16 || pad.axes.length < 4) return null;
  let buttons = 0;
  for (const [index, bit] of STANDARD_BUTTONS)
    if (pad.buttons[index]?.pressed === true) buttons |= bit;
  const stick = (value: number | undefined) => clamp((value ?? 0) * 32767, -32768, 32767);
  return {
    buttons,
    lt: clamp((pad.buttons[6]?.value ?? 0) * 255, 0, 255),
    rt: clamp((pad.buttons[7]?.value ?? 0) * 255, 0, 255),
    lx: stick(pad.axes[0]),
    // The Gamepad API reports up as negative; the Xbox 360 report reports up as positive.
    ly: stick(-(pad.axes[1] ?? 0)),
    rx: stick(pad.axes[2]),
    ry: stick(-(pad.axes[3] ?? 0)),
  };
}

const same = (a: GamepadState, b: GamepadState): boolean =>
  a.buttons === b.buttons &&
  a.lt === b.lt &&
  a.rt === b.rt &&
  a.lx === b.lx &&
  a.ly === b.ly &&
  a.rx === b.rx &&
  a.ry === b.ry;

interface Active {
  slot: number;
  last: GamepadState;
  sentAt: number;
}

export function createGamepadController(options: GamepadControllerOptions): GamepadController {
  const pollMs = Math.max(MIN_POLL_MS, options.pollMs ?? 8);
  const repeatMs = options.repeatMs ?? 500;
  const probeMs = options.probeMs ?? 2_000;
  const probeAttempts = options.probeAttempts ?? 5;
  const retryAfterReleaseMs = options.retryAfterReleaseMs ?? 2_000;
  const now = options.nowMs ?? Date.now;
  const every = options.setInterval ?? ((run, ms) => setInterval(run, ms));
  const stopEvery = options.clearInterval ?? ((handle) => clearInterval(handle as never));
  const listeners = new Set<(supported: boolean) => void>();
  /** Physical pad index to what is plugged in on the host. */
  const active = new Map<number, Active>();
  /** Physical pad index to the earliest time it may try to connect again. */
  const blockedUntil = new Map<number, number>();
  const rumbling = new Map<number, number>();
  let supported = false;
  let started = false;
  let stopped = false;
  let pollTimer: unknown;
  let probeTimer: unknown;
  let attempts = 0;

  const send = (message: GamepadViewerMessage): boolean => {
    try {
      return options.send(encodeGamepadMessage(message));
    } catch {
      return false;
    }
  };

  const freeSlot = (): number => {
    const taken = new Set(Array.from(active.values(), (entry) => entry.slot));
    for (let slot = 0; slot < GAMEPAD_HOST_SLOTS; slot += 1) if (!taken.has(slot)) return slot;
    return -1;
  };

  const find = (index: number): GamepadLike | null => {
    for (const pad of options.getGamepads()) if (pad && pad.index === index) return pad;
    return null;
  };

  const silence = (index: number) => {
    if (!rumbling.delete(index)) return;
    void Promise.resolve(find(index)?.vibrationActuator?.reset()).catch(() => undefined);
  };

  const release = (index: number) => {
    const entry = active.get(index);
    if (!entry) return;
    active.delete(index);
    silence(index);
    // A disconnect makes the host go neutral and unplug; no button can stay held.
    send({ type: "gamepad-disconnect", slot: entry.slot });
  };

  const releaseAll = () => {
    for (const index of Array.from(active.keys())) release(index);
  };

  const poll = () => {
    if (stopped) return;
    if (!supported || !options.enabled() || !options.admitted()) {
      releaseAll();
      return;
    }
    const at = now();
    const seen = new Set<number>();
    for (const pad of options.getGamepads()) {
      if (!pad || !pad.connected) continue;
      const state = gamepadToState(pad);
      if (!state) continue;
      seen.add(pad.index);
      let entry = active.get(pad.index);
      if (!entry) {
        if ((blockedUntil.get(pad.index) ?? 0) > at) continue;
        const slot = freeSlot();
        if (slot < 0) continue;
        const ok = send({
          type: "gamepad-connect",
          slot,
          ...(pad.vibrationActuator ? { rumble: true as const } : {}),
        });
        if (!ok) continue;
        entry = { slot, last: NEUTRAL_GAMEPAD_STATE, sentAt: -Infinity };
        active.set(pad.index, entry);
      }
      if (same(state, entry.last) && at - entry.sentAt < repeatMs) continue;
      if (send({ type: "gamepad-state", slot: entry.slot, state })) {
        entry.last = state;
        entry.sentAt = at;
      }
    }
    // Hot-unplug: a pad that stopped being reported is released at once.
    for (const index of Array.from(active.keys())) if (!seen.has(index)) release(index);
  };

  const ensurePolling = () => {
    if (pollTimer !== undefined || stopped) return;
    pollTimer = every(poll, pollMs);
  };

  const setSupported = (value: boolean) => {
    if (supported === value) return;
    supported = value;
    if (!value) releaseAll();
    for (const listener of Array.from(listeners)) listener(value);
  };

  return {
    start() {
      if (started || stopped) return;
      started = true;
      const ask = () => {
        if (supported || stopped || attempts >= probeAttempts) {
          if (probeTimer !== undefined) stopEvery(probeTimer);
          probeTimer = undefined;
          return;
        }
        attempts += 1;
        send({ type: "gamepad-probe" });
      };
      ask();
      probeTimer = every(ask, probeMs);
      ensurePolling();
    },
    handleHost(message) {
      if (stopped) return;
      if (message.type === "gamepad-support") {
        setSupported(true);
        if (probeTimer !== undefined) stopEvery(probeTimer);
        probeTimer = undefined;
        return;
      }
      if (!supported) return;
      if (message.type === "gamepad-released") {
        for (const [index, entry] of Array.from(active.entries())) {
          if (entry.slot !== message.slot) continue;
          active.delete(index);
          silence(index);
          blockedUntil.set(index, now() + retryAfterReleaseMs);
        }
        return;
      }
      if (message.type === "gamepad-rumble") {
        for (const [index, entry] of active.entries()) {
          if (entry.slot !== message.slot) continue;
          const actuator = find(index)?.vibrationActuator;
          if (!actuator) return;
          if (message.low === 0 && message.high === 0) {
            silence(index);
            return;
          }
          rumbling.set(index, now());
          void Promise.resolve(
            actuator.playEffect("dual-rumble", {
              startDelay: 0,
              duration: GAMEPAD_RUMBLE_MAX_MS,
              strongMagnitude: message.low / 255,
              weakMagnitude: message.high / 255,
            }),
          ).catch(() => undefined);
          return;
        }
      }
    },
    supported: () => supported,
    onSupportChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh: poll,
    stop() {
      if (stopped) return;
      releaseAll();
      stopped = true;
      if (pollTimer !== undefined) stopEvery(pollTimer);
      if (probeTimer !== undefined) stopEvery(probeTimer);
      pollTimer = undefined;
      probeTimer = undefined;
      listeners.clear();
    },
  };
}
