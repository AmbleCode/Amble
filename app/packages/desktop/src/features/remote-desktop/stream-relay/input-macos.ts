import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Writable, Readable } from "node:stream";
import { join } from "node:path";
import { app } from "electron";
import type { StreamInputEvent, StreamInputOutcome } from "@getpaseo/protocol/remote-desktop";
import type { CaptureInputSink } from "./capture-window.js";
import { applyHostInputPolicy, BindingGenerations, InputOwnership } from "./input-ownership.js";
import { GuardedReplies } from "./guarded-replies.js";
import { INPUT_SHUTDOWN_GRACE_MS, toWindowsInputCommand } from "./input-windows.js";

/**
 * Physical `KeyboardEvent.code` positions, mirroring the helper's Quartz table.
 * The helper owns injection; this table exists so ownership refcounts can tell
 * that a legacy `key: "a"` and a `code: "KeyA"` are the same key on this OS.
 */
export const MAC_PHYSICAL_KEYS: Record<string, number> = {
  KeyA: 0,
  KeyB: 11,
  KeyC: 8,
  KeyD: 2,
  KeyE: 14,
  KeyF: 3,
  KeyG: 5,
  KeyH: 4,
  KeyI: 34,
  KeyJ: 38,
  KeyK: 40,
  KeyL: 37,
  KeyM: 46,
  KeyN: 45,
  KeyO: 31,
  KeyP: 35,
  KeyQ: 12,
  KeyR: 15,
  KeyS: 1,
  KeyT: 17,
  KeyU: 32,
  KeyV: 9,
  KeyW: 13,
  KeyX: 7,
  KeyY: 16,
  KeyZ: 6,
  Digit0: 29,
  Digit1: 18,
  Digit2: 19,
  Digit3: 20,
  Digit4: 21,
  Digit5: 23,
  Digit6: 22,
  Digit7: 26,
  Digit8: 28,
  Digit9: 25,
  ShiftLeft: 56,
  ShiftRight: 60,
  ControlLeft: 59,
  ControlRight: 62,
  AltLeft: 58,
  AltRight: 61,
  MetaLeft: 55,
  MetaRight: 54,
  CapsLock: 57,
  Space: 49,
  Tab: 48,
  Enter: 36,
  NumpadEnter: 76,
  Escape: 53,
  Backspace: 51,
  Delete: 117,
  Home: 115,
  End: 119,
  PageUp: 116,
  PageDown: 121,
  Insert: 114,
  ContextMenu: 110,
  ArrowUp: 126,
  ArrowDown: 125,
  ArrowLeft: 123,
  ArrowRight: 124,
  F1: 122,
  F2: 120,
  F3: 99,
  F4: 118,
  F5: 96,
  F6: 97,
  F7: 98,
  F8: 100,
  F9: 101,
  F10: 109,
  F11: 103,
  F12: 111,
  // The keypad is mirrored from the helper: kVK_ANSI_* virtual keys, where the
  // digits (0x52-0x59, 0x5B, 0x5C) are distinct from the operators.
  Numpad0: 82,
  Numpad1: 83,
  Numpad2: 84,
  Numpad3: 85,
  Numpad4: 86,
  Numpad5: 87,
  Numpad6: 88,
  Numpad7: 89,
  Numpad8: 91,
  Numpad9: 92,
  NumpadAdd: 69,
  NumpadSubtract: 78,
  NumpadMultiply: 67,
  NumpadDivide: 75,
  NumpadDecimal: 65,
  // Punctuation: kVK_ANSI_*, and kVK_ISO_Section for IntlBackslash.
  Period: 47,
  Slash: 44,
  Comma: 43,
  Semicolon: 41,
  Quote: 39,
  BracketLeft: 33,
  BracketRight: 30,
  Backslash: 42,
  Minus: 27,
  Equal: 24,
  Backquote: 50,
  IntlBackslash: 10,
};

/**
 * Named keys a key-name-only peer can still ask for, in Quartz virtual key
 * codes. Positions Apple does not define are absent rather than invented.
 */
export const MAC_NAMED_KEYS: Record<string, number> = {
  Enter: 36,
  Tab: 48,
  Escape: 53,
  Backspace: 51,
  Delete: 117,
  Space: 49,
  ArrowUp: 126,
  ArrowDown: 125,
  ArrowLeft: 123,
  ArrowRight: 124,
  Shift: 56,
  Control: 59,
  Alt: 58,
  Meta: 55,
  Home: 115,
  End: 119,
  PageUp: 116,
  PageDown: 121,
  Insert: 114,
  CapsLock: 57,
  ContextMenu: 110,
  NumpadEnter: 76,
  NumpadAdd: 69,
  NumpadSubtract: 78,
  NumpadMultiply: 67,
  NumpadDecimal: 65,
  NumpadDivide: 75,
  " ": 49,
  ...Object.fromEntries(
    [
      ["F1", 122],
      ["F2", 120],
      ["F3", 99],
      ["F4", 118],
      ["F5", 96],
      ["F6", 97],
      ["F7", 98],
      ["F8", 100],
      ["F9", 101],
      ["F10", 109],
      ["F11", 103],
      ["F12", 111],
    ].map(([name, code]) => [name as string, code as number]),
  ),
};

const MAC_LETTER_CODES: Record<string, number> = {
  a: 0,
  b: 11,
  c: 8,
  d: 2,
  e: 14,
  f: 3,
  g: 5,
  h: 4,
  i: 34,
  j: 38,
  k: 40,
  l: 37,
  m: 46,
  n: 45,
  o: 31,
  p: 35,
  q: 12,
  r: 15,
  s: 1,
  t: 17,
  u: 32,
  v: 9,
  w: 13,
  x: 7,
  y: 16,
  z: 6,
  "0": 29,
  "1": 18,
  "2": 19,
  "3": 20,
  "4": 21,
  "5": 23,
  "6": 22,
  "7": 26,
  "8": 28,
  "9": 25,
};

/** Mirrors the helper's `symbolKeys`: the US-layout key for each symbol. */
export const MAC_SYMBOL_KEYS: Record<string, number> = {
  ".": 47,
  ">": 47,
  "/": 44,
  "?": 44,
  ",": 43,
  "<": 43,
  ";": 41,
  ":": 41,
  "'": 39,
  '"': 39,
  "[": 33,
  "{": 33,
  "]": 30,
  "}": 30,
  "\\": 42,
  "|": 42,
  "-": 27,
  _: 27,
  "=": 24,
  "+": 24,
  "`": 50,
  "~": 50,
  "!": 18,
  "@": 19,
  "#": 20,
  $: 21,
  "%": 23,
  "^": 22,
  "&": 26,
  "*": 28,
  "(": 25,
  ")": 29,
};

/** The one Quartz key a wire event resolves to, for ownership refcounts. */
export function canonicalMacKey(event: { key: string; code?: string }): string {
  const code = event.code ? MAC_PHYSICAL_KEYS[event.code] : undefined;
  if (code !== undefined) return `vk:${code}`;
  const named = MAC_NAMED_KEYS[event.key];
  if (named !== undefined) return `vk:${named}`;
  if (event.key.length === 1) {
    const placed = MAC_LETTER_CODES[event.key.toLowerCase()] ?? MAC_SYMBOL_KEYS[event.key];
    if (placed !== undefined) return `vk:${placed}`;
    return `unicode:${event.key.toLowerCase()}`;
  }
  return `name:${event.key}`;
}

/**
 * One command for the Quartz helper. It reads the physical code and the key
 * name and has no use for a Windows virtual key, so that field never reaches
 * this wire.
 */
function toMacCommand(event: StreamInputEvent, sessionId: string) {
  const command = toWindowsInputCommand(event, { sessionId });
  if (command.kind !== "key") return command;
  return {
    kind: "key",
    key: command.key,
    ...(command.code !== undefined ? { code: command.code } : {}),
    down: command.down,
    sessionId,
  };
}
/** The bundled Quartz helper; `--watch` makes the same binary report real local input. */
export function macInputHelperPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "native-desktop-input", "amble-input")
    : join(app.getAppPath(), "toolchain", "native-desktop-input", "runtime", "amble-input");
}

/** Quartz helper is bundled with Amble and requests genuine macOS Accessibility consent. */
export function createMacInputSink(options?: {
  spawnHelper?: () => ChildProcessByStdio<Writable, Readable, null>;
}): CaptureInputSink {
  const spawnHelper =
    options?.spawnHelper ??
    (() => spawn(macInputHelperPath(), [], { stdio: ["pipe", "pipe", "ignore"] }));
  let helper: ChildProcessByStdio<Writable, Readable, null> | null = null;
  let ready = false;
  let output = "";
  const waiters = new Set<(value: boolean) => void>();
  const settle = (value: boolean) => {
    for (const done of waiters) done(value);
    waiters.clear();
  };
  const bound = new Set<string>();
  const replies = new GuardedReplies();
  let writes = 0;
  const unavailable = new Map<string, () => void>();
  // Concurrent sessions share one global OS keyboard and mouse: this ledger is
  // what keeps one session's release from lifting another's held key or button.
  const ownership = new InputOwnership();
  // Binds are fenced by generation: an older pending start cannot overwrite a
  // newer screen rectangle or recreate a session that already ended.
  const generations = new BindingGenerations();
  let closed = false;
  /**
   * Queues a teardown command on the live helper. A closing sink must never
   * spawn a new helper just to release input it no longer owns.
   */
  const teardown = (command: object): boolean => {
    try {
      if (!helper) return false;
      helper.stdin.write(`${JSON.stringify(command)}\n`);
      return true;
    } catch {
      return false;
    }
  };
  const failed = () => {
    const wasReady = ready;
    ready = false;
    helper = null;
    output = "";
    settle(false);
    ownership.reset();
    replies.failAll();
    if (wasReady) for (const notify of unavailable.values()) notify();
  };
  const write = (value: object): boolean => {
    try {
      const written = helper?.stdin.write(`${JSON.stringify(value)}\n`) ?? false;
      if (written) writes += 1;
      return written;
    } catch {
      return false;
    }
  };
  const launch = () => {
    // A closed sink never brings a helper back: it would only be used to release
    // input the sink no longer owns.
    if (closed || helper) return;
    try {
      const child = spawnHelper();
      helper = child;
      const childFailed = () => {
        if (helper === child) failed();
      };
      child.stdout.on("data", (chunk: Buffer) => {
        if (helper !== child) return;
        output += chunk.toString();
        if (output.length > 1024) {
          childFailed();
          child.kill();
          return;
        }
        let newline = output.indexOf("\n");
        while (newline >= 0) {
          const line = output.slice(0, newline).trim();
          output = output.slice(newline + 1);
          if (line === "ready") {
            ready = true;
            settle(true);
          }
          if (line === "denied") settle(false);
          replies.read(line);
          newline = output.indexOf("\n");
        }
      });
      child.on("error", childFailed);
      child.on("exit", childFailed);
    } catch {
      helper = null;
    }
  };
  const sink: CaptureInputSink = {
    applyGuarded: (sessionId, event) =>
      replies.run(sessionId, () => {
        const before = writes;
        const outcome = sink.applyInput(sessionId, event);
        return { outcome, written: writes > before };
      }),
    async startSession(sessionId, target) {
      if (closed) return false;
      if (!target.screenBounds) return false;
      // Fence this attempt before anything can await: a newer start or an
      // endSession for the same session retires the generation, and this bind
      // is then dropped instead of resurrecting a retired binding or replacing
      // newer screen geometry.
      const generation = generations.start(sessionId);
      const superseded = () => !generations.isCurrent(sessionId, generation);
      // A rebind for a session that is already bound only refreshes the screen
      // rectangle: its held input is untouched, because the release for it has
      // already been sent.
      const alreadyBound = bound.has(sessionId);
      if (!alreadyBound) launch();
      if (superseded()) return false;
      const guard = target.guardPid ? { guardPid: target.guardPid } : {};
      if (!write({ kind: "bind-screen", sessionId, ...target.screenBounds, ...guard }))
        return false;
      if (superseded()) {
        // The session ended while the pipe was being written to: undo the bind
        // so no queued input can land on the retired geometry.
        write({ kind: "unbind", sessionId });
        return false;
      }
      bound.add(sessionId);
      if (target.onUnavailable) unavailable.set(sessionId, target.onUnavailable);
      if (ready) return true;
      let done!: (value: boolean) => void;
      let timer!: ReturnType<typeof setTimeout>;
      const readiness = new Promise<boolean>((resolve) => {
        done = resolve;
        waiters.add(done);
      });
      const expiration = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), 30_000);
        timer.unref?.();
      });
      try {
        const settled = await Promise.race([readiness, expiration]);
        // The binding is only reported usable while this generation still owns
        // the session; a superseding start has already rebound it.
        return settled && !superseded();
      } finally {
        clearTimeout(timer);
        waiters.delete(done);
      }
    },
    endSession(sessionId) {
      unavailable.delete(sessionId);
      generations.retire(sessionId);
      if (!bound.delete(sessionId)) return;
      // Release this session's own holds as concrete events, then drop the
      // binding. Another session's key or button is not in this list.
      for (const event of ownership.releasesFor(sessionId)) write(toMacCommand(event, sessionId));
      write({ kind: "unbind", sessionId });
    },
    applyInput(sessionId: string, event: StreamInputEvent): StreamInputOutcome {
      if (!bound.has(sessionId) || !ready) return { status: "denied", code: "STREAM_UNAVAILABLE" };
      const policy = applyHostInputPolicy(ownership, sessionId, event, canonicalMacKey);
      if (policy.kind === "deny") return { status: "denied", code: policy.code };
      if (policy.kind === "drop") return { status: "accepted" };
      return write(toMacCommand(policy.event, sessionId))
        ? { status: "accepted" }
        : { status: "denied", code: "STREAM_UNAVAILABLE" };
    },
    close() {
      closed = true;
      unavailable.clear();
      // Every pending start is stale once the sink is gone, so none can rebind.
      generations.clear();
      // A closing sink must not spawn or write to a helper it no longer owns.
      teardown({ kind: "release-all" });
      ownership.reset();
      replies.failAll();
      const child = helper;
      helper = null;
      ready = false;
      bound.clear();
      settle(false);
      // The helper still has to read the release and run its EOF handler, so the
      // pipe is closed first and the process is killed only if it will not exit.
      try {
        child?.stdin.end?.();
      } catch {
        /* Already closed. */
      }
      const kill = setTimeout(() => child?.kill(), INPUT_SHUTDOWN_GRACE_MS);
      kill.unref?.();
    },
  };
  return sink;
}
