import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  decodeNativeClipboardBase64,
  encodeNativeClipboardBase64,
  inspectNativeClipboardPng,
} from "@getpaseo/protocol/native-clipboard-image";
import { isValidNativeClipboardText } from "@getpaseo/protocol/whole-desktop";
import type { DesktopClipboardAdapter } from "./actions";

/**
 * Opt-in automatic clipboard sync for one native remote-desktop session.
 *
 * Safety rules this module enforces, all of them testable with fakes:
 *  - nothing moves when sync starts: the first pass only records what each side already holds;
 *  - nothing moves while the viewer is view-only, unfocused, or after the lease or session changed;
 *  - a hidden (password-manager) item is never read on the host, and never sent from this device;
 *  - what this module wrote to a side is never sent back from that side (loop prevention);
 *  - text is capped at 64 KiB and images at 8 MiB PNG, both re-checked before and after transfer;
 *  - at most one pass at a time, a fixed poll interval, and 12 transfers a minute per direction.
 */
export interface ClipboardSyncAdapter extends DesktopClipboardAdapter {
  /** PNG bytes of the device clipboard, or null when it holds no image. */
  readPng?(): Promise<Uint8Array | null>;
  writePng?(png: Uint8Array): Promise<void>;
  /**
   * Whether the platform marks the current device clipboard item as hidden (a password). Absent when this
   * device cannot see those marks, which keeps this device from sending anything automatically.
   */
  isConcealed?(): Promise<boolean>;
}

export interface ClipboardSyncContext {
  client: Pick<DaemonClient, "readDesktopClipboard" | "writeDesktopClipboardContent">;
  sessionId: string;
  scope: object;
  /** The viewer's existing clipboard permission (owner, live session, connected, host supports sync). */
  allowed: boolean;
  /** Owner with control. View-only never syncs. */
  control: boolean;
  /** The viewer panel is visible and this window has focus. */
  focused: boolean;
}

export type ClipboardSyncNote = "hidden" | "slow" | "denied" | "ended" | "permission" | "view-only";
export interface ClipboardSyncStatus {
  state: "off" | "on" | "paused" | "stopped";
  /** True when this device may also send; false means computer-to-device only. */
  send: boolean;
  note?: ClipboardSyncNote;
}

export interface ClipboardSyncTimers {
  now(): number;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}
const realTimers: ClipboardSyncTimers = {
  now: () => Date.now(),
  setTimer: (run, ms) => setTimeout(run, ms),
  clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export const CLIPBOARD_SYNC_POLL_MS = 2_000;
export const CLIPBOARD_SYNC_MAX_BACKOFF_MS = 30_000;
export const CLIPBOARD_SYNC_MAX_PER_MINUTE = 12;
const FATAL_CODES = new Set(["STREAM_REVOKED", "STREAM_ACCESS_DENIED", "STREAM_INPUT_DENIED"]);

function fnv(text: string, seed: number): number {
  let hash = seed;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
/** Content signature. Line endings are folded so a platform that rewrites them is not an "edit". */
export function textSignature(text: string): string {
  const folded = text.replace(/\r\n/g, "\n");
  return `t${folded.length}:${fnv(folded, 2166136261)}:${fnv(folded, 7)}`;
}
export function pngSignature(bytes: Uint8Array): string {
  let a = 2166136261;
  let b = 7;
  for (let i = 0; i < bytes.length; i++) {
    a = Math.imul(a ^ bytes[i]!, 16777619);
    b = Math.imul(b ^ bytes[i]!, 2246822519);
  }
  return `p${bytes.length}:${a >>> 0}:${b >>> 0}`;
}

interface Side {
  last: string | null;
  /** Signatures this module itself wrote to the side; seeing one again is an echo, not an edit. */
  echoes: Set<string>;
}

export function createClipboardAutoSync(input: {
  context(): ClipboardSyncContext | null;
  adapter: ClipboardSyncAdapter;
  includeImages(): boolean;
  /** True while a manual Send or Copy is running, so the two never overlap. */
  manualPending(): boolean;
  status(status: ClipboardSyncStatus): void;
  timers?: ClipboardSyncTimers;
}) {
  const timers = input.timers ?? realTimers;
  let running = false;
  let epoch = 0;
  let timer: unknown;
  let busy = false;
  let backoff = CLIPBOARD_SYNC_POLL_MS;
  let failures = 0;
  let permissionFailures = 0;
  let owner: ClipboardSyncContext | null = null;
  let local: Side = { last: null, echoes: new Set() };
  let remote: Side = { last: null, echoes: new Set() };
  const windows = { send: [] as number[], receive: [] as number[] };

  const canSend = () => owner?.control === true && typeof input.adapter.isConcealed === "function";
  const publish = (state: ClipboardSyncStatus["state"], note?: ClipboardSyncNote) =>
    input.status({ state, send: canSend(), ...(note ? { note } : {}) });
  const same = (at: number) => {
    const current = input.context();
    return (
      running &&
      epoch === at &&
      owner !== null &&
      current?.allowed === true &&
      current.control &&
      current.scope === owner.scope &&
      current.client === owner.client &&
      current.sessionId === owner.sessionId
    );
  };
  const stop = (note?: ClipboardSyncNote) => {
    const wasRunning = running;
    running = false;
    epoch++;
    if (timer !== undefined) timers.clearTimer(timer);
    timer = undefined;
    owner = null;
    publish(note ? "stopped" : "off", note);
    return wasRunning;
  };
  const allow = (direction: "send" | "receive") => {
    const now = timers.now();
    const list = windows[direction].filter((at) => now - at < 60_000);
    windows[direction] = list;
    if (list.length >= CLIPBOARD_SYNC_MAX_PER_MINUTE) return false;
    list.push(now);
    return true;
  };
  const schedule = (ms: number) => {
    if (!running) return;
    timer = timers.setTimer(() => void pass(epoch), ms);
  };
  const observe = (side: Side, signature: string): "same" | "echo" | "new" => {
    if (side.last === signature) return "same";
    side.last = signature;
    if (side.echoes.has(signature)) return "echo";
    side.echoes.clear();
    return "new";
  };

  type RemoteItem =
    | { kind: "text"; text: string; signature: string }
    | { kind: "png"; bytes: Uint8Array; signature: string }
    | { kind: "hidden" | "empty"; signature: string }
    | { kind: "stop"; note: ClipboardSyncNote }
    | { kind: "retry" };

  async function readRemote(at: number): Promise<RemoteItem> {
    const ctx = owner!;
    const response = await ctx.client.readDesktopClipboard(ctx.sessionId, {
      sync: true,
      images: input.includeImages(),
    });
    if (!same(at)) return { kind: "retry" };
    const result = response.result;
    if (result.status === "denied")
      return FATAL_CODES.has(result.code) ? { kind: "stop", note: "denied" } : { kind: "retry" };
    if (result.status === "concealed") return { kind: "hidden", signature: "hidden" };
    if (result.status === "read" && result.text !== "" && isValidNativeClipboardText(result.text))
      return { kind: "text", text: result.text, signature: textSignature(result.text) };
    if (result.status === "image" && input.includeImages()) {
      const bytes = decodeNativeClipboardBase64(result.base64);
      if (bytes && inspectNativeClipboardPng(bytes))
        return { kind: "png", bytes, signature: pngSignature(bytes) };
    }
    return { kind: "empty", signature: "" };
  }

  /** Writes one received item to this device and records it, and what the device then reports, as ours. */
  async function applyToDevice(item: RemoteItem): Promise<void> {
    if (item.kind === "text") await input.adapter.writeText(item.text);
    else if (item.kind === "png" && input.adapter.writePng)
      await input.adapter.writePng(item.bytes);
    else return;
    local.echoes.add(item.signature);
    local.last = item.signature;
    const readback = await localSignature().catch(() => null);
    if (readback?.signature) {
      local.echoes.add(readback.signature);
      local.last = readback.signature;
    }
  }

  async function receive(at: number): Promise<"ok" | "stop" | "retry"> {
    const item = await readRemote(at);
    if (item.kind === "stop") {
      stop(item.note);
      return "stop";
    }
    if (item.kind === "retry") return "retry";
    if (!same(at)) return "retry";
    const first = remote.last === null;
    const change = observe(remote, item.signature);
    if (first || change !== "new" || (item.kind !== "text" && item.kind !== "png")) return "ok";
    if (local.last === item.signature) return "ok";
    if (!allow("receive")) {
      remote.last = "slow";
      publish("on", "slow");
      return "ok";
    }
    await applyToDevice(item);
    return "ok";
  }

  type LocalItem =
    | { kind: "text"; text: string; signature: string }
    | { kind: "png"; bytes: Uint8Array; signature: string }
    | { kind: "hidden" | "empty"; signature: string };

  async function localSignature(): Promise<LocalItem> {
    const adapter = input.adapter;
    if (adapter.isConcealed && (await adapter.isConcealed()))
      return { kind: "hidden", signature: "hidden" };
    const text = await adapter.readText();
    if (text !== "")
      return isValidNativeClipboardText(text)
        ? { kind: "text", text, signature: textSignature(text) }
        : { kind: "empty", signature: "" };
    if (input.includeImages() && adapter.readPng) {
      const bytes = await adapter.readPng();
      if (bytes && inspectNativeClipboardPng(bytes))
        return { kind: "png", bytes, signature: pngSignature(bytes) };
    }
    return { kind: "empty", signature: "" };
  }

  async function sendItem(at: number, item: LocalItem): Promise<boolean> {
    const ctx = owner!;
    if (item.kind !== "text" && item.kind !== "png") return true;
    const content =
      item.kind === "text" ? { text: item.text } : { png: encodeNativeClipboardBase64(item.bytes) };
    const response = await ctx.client.writeDesktopClipboardContent(ctx.sessionId, content, {
      auto: true,
    });
    if (!same(at)) return false;
    const result = response.result;
    if (result.status === "denied") {
      if (FATAL_CODES.has(result.code)) stop("denied");
      return false;
    }
    remote.echoes.add(item.signature);
    remote.last = item.signature;
    if (item.kind === "png" && allow("send")) {
      // The host re-encodes an image, so learn what it now reports and treat that as ours too.
      const echo = await readRemote(at).catch(() => null);
      if (echo && (echo.kind === "png" || echo.kind === "text")) {
        remote.echoes.add(echo.signature);
        remote.last = echo.signature;
      }
    }
    return true;
  }

  async function send(at: number): Promise<void> {
    if (!canSend()) return;
    const item = await localSignature();
    if (!same(at)) return;
    const first = local.last === null;
    const change = observe(local, item.signature);
    if (item.kind === "hidden") {
      publish("on", "hidden");
      return;
    }
    if (first || change !== "new" || (item.kind !== "text" && item.kind !== "png")) return;
    if (remote.last === item.signature) return;
    if (!allow("send")) {
      local.last = "slow";
      publish("on", "slow");
      return;
    }
    await sendItem(at, item);
  }

  const isPermissionError = (error: unknown) =>
    error instanceof Error &&
    /permission|denied|NotAllowed|focus/i.test(`${error.name} ${error.message}`);

  async function pass(at: number): Promise<void> {
    if (!running || epoch !== at || busy) return;
    busy = true;
    try {
      if (!same(at)) {
        const now = input.context();
        stop(now?.allowed && !now.control ? "view-only" : "ended");
        return;
      }
      const ctx = input.context()!;
      if (!ctx.focused || input.manualPending()) {
        publish("paused");
        return;
      }
      publish("on");
      const outcome = await receive(at);
      if (outcome === "ok" && same(at)) await send(at);
      failures = 0;
      permissionFailures = 0;
      backoff =
        outcome === "retry"
          ? Math.min(CLIPBOARD_SYNC_MAX_BACKOFF_MS, backoff * 2)
          : CLIPBOARD_SYNC_POLL_MS;
    } catch (error) {
      if (!same(at)) return;
      failures++;
      if (isPermissionError(error) && ++permissionFailures >= 2) stop("permission");
      else if (failures >= 6) stop("ended");
      else backoff = Math.min(CLIPBOARD_SYNC_MAX_BACKOFF_MS, backoff * 2);
    } finally {
      busy = false;
      if (running && epoch === at) schedule(backoff);
    }
  }

  return {
    start() {
      const ctx = input.context();
      if (running) return;
      if (!ctx?.allowed) return;
      if (!ctx.control) {
        input.status({ state: "stopped", send: false, note: "view-only" });
        return;
      }
      running = true;
      epoch++;
      owner = ctx;
      local = { last: null, echoes: new Set() };
      remote = { last: null, echoes: new Set() };
      windows.send = [];
      windows.receive = [];
      backoff = CLIPBOARD_SYNC_POLL_MS;
      failures = 0;
      permissionFailures = 0;
      publish("on");
      void pass(epoch);
    },
    stop: () => stop(),
    /** Stop because the lease, session or permission changed. Reports why. */
    revoke: () => (running ? stop("ended") : false),
    /** Run one pass now (tests drive time themselves). */
    tick: () => pass(epoch),
    isRunning: () => running,
  };
}
