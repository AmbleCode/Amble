import {
  ELEVATED_END_REASONS,
  decodeElevatedBase64,
  elevatedFrameMessage,
  encodeElevatedMessage,
  type ElevatedHostMessage,
} from "@getpaseo/protocol/desktop-elevated-channel";
import {
  runElevatedDeviceHandshake,
  type ElevatedDeviceKeyStore,
  type ElevatedDeviceSession,
  type ElevatedFrameLink,
  type ElevatedServicePins,
} from "@getpaseo/protocol/desktop-elevated-device";
import {
  elevatedInputPlaintext,
  elevatedLockInputPlaintext,
  elevatedSecureAttentionPlaintext,
} from "@getpaseo/protocol/desktop-elevated-input";
import {
  decodeElevatedPipeFrame,
  encodeElevatedPipeFrame,
  type ElevatedPipeFrame,
  type ElevatedRefusal,
} from "@getpaseo/protocol/desktop-elevated-pipe";
import {
  createElevatedScreenAssembler,
  elevatedScreenRequestPlaintext,
  type ElevatedScreenPicture,
} from "@getpaseo/protocol/desktop-elevated-screen";
import type {
  DesktopPermissionCapability,
  DesktopPermissionLevel,
} from "@getpaseo/protocol/desktop-permission-levels";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

/**
 * The viewing device's elevated input, for one remote desktop session.
 *
 * It runs the handshake of `desktop-elevated-device.ts` over the elevated
 * messages on the session's direct input channel, then carries input events as
 * sealed frames, and does so ONLY while the host reports the pointer or
 * foreground on a window Windows protects (`setProtected`, fed by the host's
 * existing `input-protected` notice). Every other event stays on ordinary
 * input. It never asks for a higher level: raising happens at the computer.
 *
 * While the computer is locked (`setLocked`), and only for a device the service
 * reports the lock-screen capability for, it also asks for pictures of the lock
 * screen. Every event is then taken: sealed when the service can carry it and
 * dropped otherwise, never handed back to ordinary input, because it may be part
 * of a password. New input needs a picture on show and names its lock instance,
 * so nothing typed for one lock screen is delivered to another desktop.
 *
 * Absence is detected, not assumed: a host that does not know the messages says
 * nothing, so an unanswered open request means "no elevated input" and the
 * session carries on with today's protected-window notice.
 */

export interface ElevatedInputTransport {
  /** Sends one message on the direct input channel. False when it is not open. */
  send(text: string): boolean;
  /** Elevated messages from the host; returns the unsubscribe. */
  onMessage(handler: (message: ElevatedHostMessage) => void): () => void;
}

export type ElevatedInputPhase =
  | "idle"
  | "opening"
  | "handshaking"
  | "ready"
  /** Host or service absent, busy or not answering; ordinary input only. */
  | "unavailable"
  /** The service refused this device or lowered its level; sending stopped. */
  | "refused"
  /** The relay session ended; a later protected window may start a new one. */
  | "ended"
  /**
   * The service does not know this device. `code` must be matched with the
   * computer's; nothing is pinned until the person calls `confirmEnrollment`.
   */
  | "enrolling"
  /** The pinned service has not approved this device yet; tries again after a back-off. */
  | "waiting";

export interface ElevatedInputStatus {
  phase: ElevatedInputPhase;
  level?: DesktopPermissionLevel;
  /**
   * What the service said this device holds beyond its level, as of the last READY.
   * Kept after the session ends so the key bar can show a granted button; cleared by a
   * refusal. Absent when nothing is granted. The service checks again for every event.
   */
  capabilities?: readonly DesktopPermissionCapability[];
  refusal?: ElevatedRefusal;
  /** The enrollment code to match, while enrolling. */
  code?: string;
  /** Why the last attempt did not become ready. */
  reason?: string;
}

export interface ElevatedInputControllerOptions {
  store: ElevatedDeviceKeyStore;
  pins: ElevatedServicePins;
  /** Names the computer in `pins`. */
  computerId: string;
  transport: ElevatedInputTransport;
  /** Events held for a handshake that then failed; the caller sends them as ordinary input. */
  fallback?: (events: StreamInputEvent[]) => void;
  openTimeoutMs?: number;
  handshakeTimeoutMs?: number;
  /** After unavailable or ended, how long until a protected window tries again. */
  retryAfterMs?: number;
  /** Close the service session this long after the window stops being protected. */
  idleCloseMs?: number;
  /**
   * True only while the captured surface is known, from the authenticated
   * session on the owner connection and never from the relay, to be the whole
   * virtual screen exactly (one display). The service maps pointer fractions to
   * the whole virtual screen, so with any other surface a click would land
   * somewhere the person did not aim. Without it, pointer events stay ordinary
   * input and only keys, wheel and text go elevated. Absent means false.
   */
  pointerCoversScreen?: () => boolean;
  maxHeldEvents?: number;
  maxQueuedFrames?: number;
  now?: () => number;
  /** The lock screen picture to show, or null when there is none to show. */
  onScreen?: (picture: ElevatedScreenPicture | null) => void;
  /** The service's own word on the lock: true when it says the computer is not locked. */
  onServiceLock?: (unlocked: boolean) => void;
  /** Pause between a picture arriving and asking for the next one. */
  screenIntervalMs?: number;
  /** Ask again when a requested picture has not arrived in this long. */
  screenTimeoutMs?: number;
}

export interface ElevatedInputController {
  status(): ElevatedInputStatus;
  onChange(listener: (status: ElevatedInputStatus) => void): () => void;
  /** The host's `input-protected` notice. */
  setProtected(value: boolean): void;
  /** Whether the computer reports its screen as locked. */
  setLocked(value: boolean): void;
  /**
   * Offers one input event. True means it was taken (sent sealed, or held for
   * the handshake in progress) and the caller must NOT also send it as ordinary
   * input; false means the caller sends it as it always did. While locked, `madeOn`
   * is the lock instance of the picture the person was looking at.
   */
  send(event: StreamInputEvent, madeOn?: number): boolean;
  /**
   * Call only after the person confirmed the code matches the one the computer
   * showed. Saves the service key as the pin; the next protected window then
   * connects with it. False when nothing is waiting for confirmation.
   */
  confirmEnrollment(): Promise<boolean>;
  /** Discards the pending enrollment; nothing is pinned and a back-off applies. */
  cancelEnrollment(): void;
  /**
   * Opens a session, only for a computer already pinned and only when none is open, so the
   * granted capabilities are known before any protected window. Never enrolls and never
   * asks for a higher level.
   */
  probe(): Promise<void>;
  /**
   * The person asked for access from this device: opens a session so the computer records
   * the request it approves, or shows the enrollment code.
   */
  requestAccess(): void;
  /**
   * Sends Ctrl+Alt+Del as its own sealed event. False unless the service reported the
   * secure-attention capability for this device; at most once per two seconds. If no session
   * is open it starts one and sends when ready. The service decides whether it happens.
   */
  secureAttention(): boolean;
  /** Ends any service session and forgets a refusal; used when the session itself ends. */
  stop(): void;
}

const END_REASONS = new Set<string>(ELEVATED_END_REASONS);

/** The service refuses more often than this; asking sooner only wastes a frame. */
const SECURE_ATTENTION_MIN_INTERVAL_MS = 2000;

/** Frames waiting to be opened; a whole picture is under 200. */
const MAX_UNOPENED_FRAMES = 512;

/** What a key or button event holds down or lets go; null for events that hold nothing. */
function hold(event: StreamInputEvent): { id: string; down: boolean } | null {
  if (event.kind === "key")
    return { id: `key:${event.code ?? event.key}`, down: event.down !== false };
  if (event.kind === "pointer" && event.down !== undefined)
    return { id: `button:${event.button ?? "left"}`, down: event.down };
  return null;
}

export function createElevatedInputController(
  options: ElevatedInputControllerOptions,
): ElevatedInputController {
  const openTimeoutMs = options.openTimeoutMs ?? 3000;
  const handshakeTimeoutMs = options.handshakeTimeoutMs ?? 10_000;
  const retryAfterMs = options.retryAfterMs ?? 30_000;
  const idleCloseMs = options.idleCloseMs ?? 15_000;
  const maxHeld = options.maxHeldEvents ?? 16;
  const maxQueued = options.maxQueuedFrames ?? 64;
  const now = options.now ?? Date.now;
  const screenIntervalMs = options.screenIntervalMs ?? 300;
  const screenTimeoutMs = options.screenTimeoutMs ?? 5000;
  /** Fail closed: a pointer event is elevated only for fractions of a known whole screen. */
  const pointerOk = (event: StreamInputEvent) =>
    event.kind !== "pointer" ||
    (event.space === "normalized" && options.pointerCoversScreen?.() === true);
  const eligible = (event: StreamInputEvent) =>
    elevatedInputPlaintext(event) !== null && pointerOk(event);

  let state: ElevatedInputStatus = { phase: "idle" };
  let protectedNow = false;
  let generation = 0;
  let session: ElevatedDeviceSession | null = null;
  let held: StreamInputEvent[] = [];
  /** Keys and buttons whose press went as elevated input; their release must too. */
  const pressedElevated = new Set<string>();
  let queued = 0;
  let chain: Promise<unknown> = Promise.resolve();
  let retryAt = 0;
  /** Set while `enrolling`: the key the person is being asked to trust. */
  let enrolling: { serviceKey: Uint8Array } | null = null;
  let hostLacksElevated = false;
  /** A REFUSED frame the host relayed, kept in case the end message overtakes the handshake. */
  let sawRefusal: ElevatedRefusal | undefined;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let lockedNow = false;
  const assembler = createElevatedScreenAssembler();
  let screenTimer: ReturnType<typeof setTimeout> | undefined;
  /** Frames from the service are opened one at a time, in arrival order. */
  let opening: Promise<unknown> = Promise.resolve();
  /** The lock instance of the picture on show; null when none is. */
  let shownLock: number | null = null;
  /** The instance of the last picture shown, for releasing what was pressed on it. */
  let pressedLock = 0;
  let unopened = 0;
  /** From the last READY; replaced by every READY and dropped on a refusal or stop. */
  let knownCapabilities: readonly DesktopPermissionCapability[] = [];
  /** A Ctrl+Alt+Del press waiting for the session that is opening. At most one. */
  let pendingSecureAttention = false;
  let lastSecureAttentionAt = Number.NEGATIVE_INFINITY;
  const listeners = new Set<(status: ElevatedInputStatus) => void>();
  // Handshake plumbing: frames the host delivered, and whoever waits for the next one.
  let inbox: ElevatedPipeFrame[] = [];
  let waiter: { resolve(frame: ElevatedPipeFrame): void; reject(error: Error): void } | null = null;
  let openWaiter: ((status: string) => void) | null = null;

  const set = (next: ElevatedInputStatus) => {
    state = {
      ...next,
      ...(knownCapabilities.length > 0 ? { capabilities: knownCapabilities } : {}),
    };
    for (const listener of Array.from(listeners)) listener({ ...state });
  };

  const failWaiters = (error: Error) => {
    const current = waiter;
    waiter = null;
    current?.reject(error);
    openWaiter?.("closed");
    openWaiter = null;
  };

  const dropCapabilities = () => {
    knownCapabilities = [];
  };

  const flushHeldToOrdinary = () => {
    pendingSecureAttention = false;
    const events = held;
    held = [];
    // Their presses never went elevated, so neither may their releases.
    for (const event of events) {
      const item = hold(event);
      if (item) pressedElevated.delete(item.id);
    }
    if (events.length > 0) options.fallback?.(events);
  };

  const clearScreen = () => {
    if (screenTimer) clearTimeout(screenTimer);
    screenTimer = undefined;
    assembler.reset();
    if (shownLock === null) return;
    shownLock = null;
    options.onScreen?.(null);
  };

  /** Stops sending and drops what has not been sent. The caller decides the phase. */
  const teardown = (sendClose: boolean) => {
    generation += 1;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = undefined;
    session = null;
    clearScreen();
    opening = Promise.resolve();
    unopened = 0;
    pendingSecureAttention = false;
    pressedElevated.clear();
    inbox = [];
    queued = 0;
    chain = Promise.resolve();
    failWaiters(new Error("closed"));
    if (sendClose) options.transport.send(encodeElevatedMessage({ type: "elevated-close" }));
  };

  const link: ElevatedFrameLink = {
    send: (frame) => {
      if (
        !options.transport.send(
          encodeElevatedMessage(elevatedFrameMessage(encodeElevatedPipeFrame(frame))),
        )
      )
        throw new Error("channel closed");
    },
    receive: () => {
      const next = inbox.shift();
      if (next) return Promise.resolve(next);
      return new Promise<ElevatedPipeFrame>((resolve, reject) => {
        const timer = setTimeout(() => {
          if (waiter?.resolve === done) waiter = null;
          reject(new Error("timeout"));
        }, handshakeTimeoutMs);
        const done = (frame: ElevatedPipeFrame) => {
          clearTimeout(timer);
          resolve(frame);
        };
        waiter = {
          resolve: done,
          reject: (error) => {
            clearTimeout(timer);
            reject(error);
          },
        };
      });
    },
  };

  const hostEnded = (reason: string) => {
    // The service answered ENROLL_PENDING and closed: the handshake in flight finishes this.
    if (reason === "pending" && state.phase === "handshaking") return;
    // A late end from the host is the echo of our own close; it must not replace
    // the reason this attempt already failed or ended for.
    if (state.phase === "unavailable" || state.phase === "ended") return;
    const wasReady = state.phase === "ready";
    teardown(false);
    if (state.phase === "refused") return;
    if (sawRefusal) {
      flushHeldToOrdinary();
      dropCapabilities();
      set({ phase: "refused", refusal: sawRefusal });
      return;
    }
    flushHeldToOrdinary();
    retryAt = now() + retryAfterMs;
    set({ phase: wasReady ? "ended" : "unavailable", reason });
    askAgainWhileLocked();
  };

  /**
   * Nothing on a lock screen asks again by itself, so the controller does, however the
   * session ended. Called after `teardown`, which drops the timers of the old session.
   */
  const askAgainWhileLocked = () => {
    if (!lockedNow) return;
    if (screenTimer) clearTimeout(screenTimer);
    screenTimer = setTimeout(() => {
      screenTimer = undefined;
      retryAt = 0;
      if (lockedNow && mayStart()) void start();
    }, retryAfterMs);
  };

  const onHostMessage = (message: ElevatedHostMessage) => {
    if (message.type === "elevated-open-result") {
      const waiting = openWaiter;
      openWaiter = null;
      waiting?.(message.status);
      return;
    }
    if (message.type === "elevated-end") {
      hostEnded(END_REASONS.has(message.reason) ? message.reason : "closed");
      return;
    }
    const bytes = decodeElevatedBase64(message.frame);
    let frame: ElevatedPipeFrame;
    try {
      if (!bytes) throw new Error("bad frame");
      frame = decodeElevatedPipeFrame(bytes);
    } catch {
      teardown(true);
      flushHeldToOrdinary();
      set({ phase: "ended", reason: "malformed" });
      askAgainWhileLocked();
      return;
    }
    if (frame.type === "refused") sawRefusal = frame.code;
    if (state.phase === "ready") {
      // A refusal after ready is the service saying the level fell or the grant went.
      if (frame.type === "refused") {
        teardown(false);
        flushHeldToOrdinary();
        dropCapabilities();
        set({ phase: "refused", refusal: frame.code });
      } else if (frame.type === "sealed-input") {
        receiveScreen(frame);
      }
      return;
    }
    if (state.phase !== "handshaking") return;
    const waiting = waiter;
    if (waiting) {
      waiter = null;
      waiting.resolve(frame);
    } else if (inbox.length < 8) inbox.push(frame);
  };
  const offTransport = options.transport.onMessage(onHostMessage);

  const waitForOpen = (): Promise<string> => {
    let resolveOpen!: (status: string) => void;
    const promise = new Promise<string>((done) => {
      resolveOpen = done;
    });
    const timer = setTimeout(() => {
      if (openWaiter === settle) openWaiter = null;
      settle("absent");
    }, openTimeoutMs);
    /** The one place the open resolves. */
    function settle(status: string) {
      clearTimeout(timer);
      resolveOpen(status);
    }
    openWaiter = settle;
    return promise;
  };

  const sealAndSend = (current: ElevatedDeviceSession, mine: number, plaintext: Uint8Array) => {
    queued += 1;
    chain = chain
      .then(async () => {
        if (mine !== generation) return false;
        const frame = await current.sealInput(plaintext);
        if (mine !== generation) return false;
        if (
          !options.transport.send(
            encodeElevatedMessage(elevatedFrameMessage(encodeElevatedPipeFrame(frame))),
          )
        )
          throw new Error("channel closed");
        return true;
      })
      .catch(() => {
        if (mine !== generation) return;
        teardown(true);
        set({ phase: "ended", reason: "send-failed" });
        askAgainWhileLocked();
      })
      .finally(() => {
        if (mine === generation) queued -= 1;
      });
  };

  const mayShowScreen = () =>
    lockedNow && state.phase === "ready" && session?.capabilities.includes("lock-screen") === true;

  const requestScreen = () => {
    if (screenTimer) clearTimeout(screenTimer);
    screenTimer = undefined;
    if (!mayShowScreen() || !session) return;
    assembler.reset();
    sealAndSend(session, generation, elevatedScreenRequestPlaintext());
    screenTimer = setTimeout(() => {
      // Unanswered: the picture on show may no longer be what is there.
      clearScreen();
      requestScreen();
    }, screenTimeoutMs);
  };

  const nextScreen = (delayMs: number) => {
    if (screenTimer) clearTimeout(screenTimer);
    screenTimer = setTimeout(requestScreen, delayMs);
  };

  const receiveScreen = (frame: { counter: number; sealed: Uint8Array }) => {
    const current = session;
    const mine = generation;
    if (!current) return;
    if (unopened >= MAX_UNOPENED_FRAMES) {
      teardown(true);
      set({ phase: "ended", reason: "overload" });
      askAgainWhileLocked();
      return;
    }
    unopened += 1;
    const take = async () => {
      if (mine !== generation) return;
      const plaintext = await current.openFromService(frame).catch(() => null);
      if (mine !== generation) return;
      unopened -= 1;
      showScreen(plaintext);
    };
    opening = opening.then(take);
  };

  const showScreen = (plaintext: Uint8Array | null) => {
    const step = plaintext ? assembler.push(plaintext) : { status: "invalid" as const };
    // Not locked any more: whatever was on its way is not shown.
    if (!mayShowScreen()) return;
    if (step.status === "picture") {
      shownLock = step.picture.lock;
      options.onServiceLock?.(false);
      options.onScreen?.(step.picture);
      nextScreen(screenIntervalMs);
    } else if (step.status === "none") {
      clearScreen();
      if (step.unlocked) options.onServiceLock?.(true);
      nextScreen(1000);
    } else if (step.status === "invalid") {
      teardown(true);
      retryAt = now() + retryAfterMs;
      set({ phase: "ended", reason: "malformed" });
      askAgainWhileLocked();
    }
  };

  const start = async (): Promise<void> => {
    const mine = ++generation;
    inbox = [];
    sawRefusal = undefined;
    set({ phase: "opening" });
    if (
      hostLacksElevated ||
      !options.transport.send(encodeElevatedMessage({ type: "elevated-open" }))
    ) {
      flushHeldToOrdinary();
      retryAt = now() + retryAfterMs;
      set({ phase: "unavailable", reason: hostLacksElevated ? "host-absent" : "channel-closed" });
      return;
    }
    const status = await waitForOpen();
    if (mine !== generation) return;
    if (status !== "opened") {
      if (status === "absent") hostLacksElevated = true;
      flushHeldToOrdinary();
      retryAt = now() + retryAfterMs;
      set({ phase: "unavailable", reason: status });
      if (!hostLacksElevated) askAgainWhileLocked();
      return;
    }
    set({ phase: "handshaking" });
    let pinned: Uint8Array | null = null;
    try {
      pinned = await options.pins.get(options.computerId);
    } catch {
      pinned = null;
    }
    if (mine !== generation) return;
    const result = await runElevatedDeviceHandshake(options.store, link, { pinned });
    if (mine !== generation) return;
    if (result.status === "refused") {
      teardown(true);
      flushHeldToOrdinary();
      dropCapabilities();
      set({ phase: "refused", refusal: result.code });
      return;
    }
    if (result.status === "enrolling") {
      teardown(false);
      flushHeldToOrdinary();
      retryAt = now() + retryAfterMs;
      if (result.pinned) {
        // The key is already trusted; only the computer's approval is missing. Back off.
        set({ phase: "waiting", reason: "pending" });
        return;
      }
      enrolling = { serviceKey: result.serviceKey };
      set({ phase: "enrolling", code: result.code });
      return;
    }
    if (result.status === "failed") {
      teardown(true);
      flushHeldToOrdinary();
      // A different service key than the pin is a hard failure: never retried, never re-pinned.
      retryAt = result.reason === "service-key-mismatch" ? Infinity : now() + retryAfterMs;
      set({ phase: "unavailable", reason: result.reason });
      if (retryAt !== Infinity) askAgainWhileLocked();
      return;
    }
    if (result.session.level === "standard") {
      teardown(true);
      flushHeldToOrdinary();
      dropCapabilities();
      set({ phase: "refused", refusal: "not-granted" });
      return;
    }
    becameReady(result.session, mine);
  };

  /** The session is open: flush what was held, then a waiting Ctrl+Alt+Del. */
  const becameReady = (ready: ElevatedDeviceSession, mine: number) => {
    session = ready;
    knownCapabilities = ready.capabilities;
    set({ phase: "ready", level: ready.level });
    const events = held;
    held = [];
    for (const event of events) {
      const plaintext = elevatedInputPlaintext(event);
      if (plaintext) sealAndSend(ready, mine, plaintext);
      else options.fallback?.([event]);
    }
    if (pendingSecureAttention) {
      pendingSecureAttention = false;
      sendSecureAttention(ready, mine);
    }
    if (lockedNow) {
      requestScreen();
      return;
    }
    // A session opened without a protected window (to learn capabilities or for Ctrl+Alt+Del)
    // gives the service's one slot back soon.
    if (!protectedNow) armIdleClose();
  };

  /** Seals the event only when this READY carried the capability; the service checks again. */
  const sendSecureAttention = (current: ElevatedDeviceSession, mine: number) => {
    if (!current.capabilities.includes("secure-attention")) return;
    lastSecureAttentionAt = now();
    sealAndSend(current, mine, elevatedSecureAttentionPlaintext());
  };

  const armIdleClose = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      if (protectedNow || lockedNow) return;
      teardown(true);
      flushHeldToOrdinary();
      set({ phase: "idle" });
    }, idleCloseMs);
  };

  /** Whether elevated input may consider this event at all; ends the session if a display changed under a held button. */
  const admitted = (
    event: StreamInputEvent,
    release: boolean,
    item: { id: string } | null,
  ): boolean => {
    if (release ? !pressedElevated.has(item!.id) : !protectedNow) return false;
    if (event.kind !== "pointer" || pointerOk(event)) return true;
    if (release) {
      // The display set changed under a held button: end the session, which
      // lets the service release it, instead of releasing somewhere else.
      teardown(true);
      set({ phase: "ended", reason: "display-changed" });
    }
    return false;
  };

  const mayStart = () =>
    (state.phase === "idle" ||
      state.phase === "unavailable" ||
      state.phase === "ended" ||
      state.phase === "waiting") &&
    now() >= retryAt;

  /**
   * One event for the lock screen: sealed or dropped. Pointer events are fractions of the
   * picture, which is the whole virtual screen.
   */
  const sendLocked = (event: StreamInputEvent, madeOn: number | undefined) => {
    if (!mayShowScreen() || !session) return;
    if (event.kind === "pointer" && event.space !== "normalized") return;
    const item = hold(event);
    const release = item !== null && !item.down;
    // A release follows its press even when the picture has gone. Anything else must have
    // been made on a picture of the lock screen that is still the one on show.
    const follows = release && pressedElevated.has(item.id);
    const current = madeOn === shownLock ? shownLock : null;
    const lock = follows ? pressedLock : current;
    if (lock === null) return;
    // Lock 0: the press was ordinary elevated input, made before the lock.
    const plaintext =
      lock === 0 ? elevatedInputPlaintext(event) : elevatedLockInputPlaintext(event, lock);
    if (plaintext === null) return;
    if (queued >= maxQueued) {
      teardown(true);
      set({ phase: "ended", reason: "overload" });
      askAgainWhileLocked();
      return;
    }
    if (item?.down) {
      pressedElevated.add(item.id);
      pressedLock = lock;
    } else if (item) pressedElevated.delete(item.id);
    sealAndSend(session, generation, plaintext);
  };

  return {
    status: () => ({ ...state }),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setProtected(value) {
      if (protectedNow === value) return;
      protectedNow = value;
      if (value) {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = undefined;
        if (mayStart()) void start();
        return;
      }
      // Not protected any more: keep the session briefly, then give the service's slot back.
      if (state.phase === "ready" || state.phase === "handshaking" || state.phase === "opening")
        armIdleClose();
    },
    setLocked(value) {
      if (lockedNow === value) return;
      lockedNow = value;
      // What was pressed before the lock was pressed outside it.
      if (value) pressedLock = 0;
      // Events waiting for a handshake were meant for the other screen.
      held = [];
      if (value) {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = undefined;
        if (state.phase === "ready") requestScreen();
        else {
          // Locking is a reason to try again at once; a failed or refused pin stays failed.
          if (retryAt !== Infinity) retryAt = 0;
          if (mayStart()) void start();
        }
        return;
      }
      clearScreen();
      if (state.phase === "ready" || state.phase === "handshaking" || state.phase === "opening")
        armIdleClose();
    },
    async probe() {
      if (state.phase !== "idle" || !mayStart()) return;
      let pinned: Uint8Array | null = null;
      try {
        pinned = await options.pins.get(options.computerId);
      } catch {
        pinned = null;
      }
      // No pin means enrollment, which only a protected window may start.
      if (pinned === null || state.phase !== "idle" || !mayStart()) return;
      void start();
    },
    requestAccess() {
      if (state.phase === "opening" || state.phase === "handshaking") return;
      if (state.phase === "enrolling") return;
      // A fresh hello, so the request the computer lists is a current one.
      if (state.phase !== "idle") {
        teardown(state.phase === "ready");
        set({ phase: "idle" });
      }
      // A service key that did not match the pin stays failed.
      if (retryAt !== Infinity) retryAt = 0;
      if (mayStart()) void start();
    },
    secureAttention() {
      if (!knownCapabilities.includes("secure-attention")) return false;
      if (now() - lastSecureAttentionAt < SECURE_ATTENTION_MIN_INTERVAL_MS) return false;
      if (state.phase === "ready" && session) {
        if (!session.capabilities.includes("secure-attention")) return false;
        sendSecureAttention(session, generation);
        if (!protectedNow) armIdleClose();
        return true;
      }
      if (state.phase === "opening" || state.phase === "handshaking") {
        pendingSecureAttention = true;
        lastSecureAttentionAt = now();
        return true;
      }
      if (!mayStart()) return false;
      pendingSecureAttention = true;
      lastSecureAttentionAt = now();
      void start();
      return true;
    },
    send(event, madeOn) {
      if (lockedNow) {
        sendLocked(event, madeOn);
        return true;
      }
      const item = hold(event);
      // A release follows its press: elevated if the press was, ordinary if it was not.
      const release = item !== null && !item.down;
      if (!admitted(event, release, item)) return false;
      const track = () => {
        if (item?.down) pressedElevated.add(item.id);
        if (release) pressedElevated.delete(item.id);
      };
      if (state.phase === "opening" || state.phase === "handshaking") {
        // Everything waits, in order, so a failed handshake hands the caller exactly
        // the sequence it would have sent anyway (bounded; overflow goes ordinary).
        if (held.length >= maxHeld) return false;
        held.push(event);
        if (!item?.down || eligible(event)) track();
        return true;
      }
      const plaintext = elevatedInputPlaintext(event);
      // Pointer moves and anything the service cannot take stay ordinary input.
      if (plaintext === null || state.phase !== "ready" || !session) return false;
      if (queued >= maxQueued) {
        // Never reorder or silently drop sealed input: give up on this session.
        teardown(true);
        set({ phase: "ended", reason: "overload" });
        askAgainWhileLocked();
        return false;
      }
      sealAndSend(session, generation, plaintext);
      track();
      return true;
    },
    async confirmEnrollment() {
      const pending = enrolling;
      if (!pending || state.phase !== "enrolling") return false;
      try {
        await options.pins.set(options.computerId, pending.serviceKey);
      } catch {
        return false;
      }
      if (enrolling !== pending) return false;
      enrolling = null;
      retryAt = 0;
      set({ phase: "idle" });
      if (protectedNow || lockedNow) void start();
      return true;
    },
    cancelEnrollment() {
      if (!enrolling) return;
      enrolling = null;
      retryAt = now() + retryAfterMs;
      set({ phase: "idle" });
    },
    stop() {
      enrolling = null;
      offTransport();
      const hadSession = state.phase !== "idle";
      teardown(hadSession && state.phase !== "unavailable");
      lockedNow = false;
      held = [];
      listeners.clear();
      retryAt = 0;
      knownCapabilities = [];
      state = { phase: "idle" };
    },
  };
}
