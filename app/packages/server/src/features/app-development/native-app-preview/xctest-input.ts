import { timingSafeEqual } from "node:crypto";
import path from "node:path";
import { NATIVE_PREVIEW_MAX_TEXT_BYTES } from "@getpaseo/protocol/native-preview";
import {
  NativeInputRefused,
  type NativeInteractionSession,
  type NativeInteractionInput,
} from "./interaction.js";

const MAX_BYTES = 16 * 1024;
const MAX_TEXT = 4096;
const MAX_TIMEOUT_MS = 15_000;
const LONG_PRESS_MS = 500;
const POLL_MS = 25;
const TOKEN = /^[0-9a-f]{64}$/u;
const CODE = /^[A-Z0-9_]{1,64}$/u;

export interface XCTestIpcFilesystem {
  read(path: string, maxBytes: number): Promise<string>;
  writeAtomic(path: string, contents: string): Promise<void>;
  remove(path: string): Promise<void>;
}
export interface XCTestInputOptions {
  ipcDirectory: string;
  token: string;
  session: NativeInteractionSession;
  filesystem: XCTestIpcFilesystem;
  viewport: { width: number; height: number };
  currentViewport?(): { width: number; height: number };
  verifyTarget(signal: AbortSignal): Promise<boolean>;
  timeoutMs?: number;
  now?(): number;
  /** Target-owned sequence survives viewer reconnects; client replay checks remain session-scoped. */
  nextSequence?(): number;
}
export interface XCTestInputBridge {
  sendInput(envelope: unknown): Promise<void>;
  stop(): Promise<void>;
}
interface ResponseFile {
  token: string;
  sequence: number;
  ok: boolean;
  code?: string;
  noField?: boolean;
  width?: number;
  height?: number;
}
interface ReadyFile {
  token: string;
  ready: boolean;
  width: number;
  height: number;
}
interface GestureState {
  startX: number;
  startY: number;
  x: number;
  y: number;
  startedAt: number;
}
function inputPayload(
  input: NativeInteractionInput,
  gesture: GestureState | undefined,
  viewport: { width: number; height: number },
  nowMs: number,
): { payload: Record<string, unknown>; clearsGesture: boolean } {
  if (input.kind === "touch") {
    if (!gesture) throw invalid();
    const still = Math.hypot(input.x - gesture.startX, input.y - gesture.startY) < 8;
    const elapsed = Math.min(30_000, Math.max(1, nowMs - gesture.startedAt));
    if (still && elapsed < LONG_PRESS_MS)
      return {
        clearsGesture: true,
        payload: {
          kind: "tap",
          x: input.x,
          y: input.y,
          width: viewport.width,
          height: viewport.height,
        },
      };
    // A zero-distance swipe is the helper's press-and-hold; a moved pointer is a drag.
    return {
      clearsGesture: true,
      payload: {
        kind: "swipe",
        x1: gesture.startX,
        y1: gesture.startY,
        x2: still ? gesture.startX : input.x,
        y2: still ? gesture.startY : input.y,
        width: viewport.width,
        height: viewport.height,
        durationMs: elapsed,
      },
    };
  }
  if (input.kind === "swipe")
    return {
      clearsGesture: false,
      payload: {
        kind: "swipe",
        x1: input.x1,
        y1: input.y1,
        x2: input.x2,
        y2: input.y2,
        width: viewport.width,
        height: viewport.height,
        durationMs: input.durationMs,
      },
    };
  if (input.kind === "text") {
    if (
      input.text.length > MAX_TEXT ||
      /\p{Cs}/u.test(input.text) ||
      Buffer.byteLength(input.text, "utf8") > NATIVE_PREVIEW_MAX_TEXT_BYTES
    )
      throw invalid();
    return { clearsGesture: false, payload: { kind: "text", text: input.text } };
  }
  return { clearsGesture: false, payload: input };
}

function invalid(): Error {
  return new Error("IOS_XCTEST_INPUT_INVALID");
}
function denied(): Error {
  return new Error("IOS_XCTEST_INPUT_DENIED");
}
function boundedJson(value: unknown): string {
  let encoded: string;
  try {
    encoded = JSON.stringify(value);
  } catch {
    throw invalid();
  }
  if (!encoded || Buffer.byteLength(encoded, "utf8") > MAX_BYTES) throw invalid();
  return encoded;
}
function parseJson<T>(text: string): T {
  if (Buffer.byteLength(text, "utf8") > MAX_BYTES) throw invalid();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw invalid();
  }
}
function tokenEqual(actual: unknown, expected: string): boolean {
  if (typeof actual !== "string" || !TOKEN.test(actual)) return false;
  return timingSafeEqual(Buffer.from(actual, "ascii"), Buffer.from(expected, "ascii"));
}
function validViewport(value: unknown): value is { width: number; height: number } {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  const width = row.width;
  const height = row.height;
  return (
    typeof width === "number" &&
    typeof height === "number" &&
    Number.isSafeInteger(width) &&
    Number.isSafeInteger(height) &&
    width >= 1 &&
    width <= 7680 &&
    height >= 1 &&
    height <= 4320
  );
}
function validPoint(value: number, limit: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value < limit;
}
function readEnvelope(raw: unknown): { sequence: number; input: NativeInteractionInput } {
  if (!raw || typeof raw !== "object") throw invalid();
  const row = raw as Record<string, unknown>;
  const sequence = row.sequence;
  if (
    typeof sequence !== "number" ||
    !Number.isSafeInteger(sequence) ||
    sequence < 0 ||
    !row.input ||
    typeof row.input !== "object"
  )
    throw invalid();
  return { sequence, input: row.input as NativeInteractionInput };
}

/** The helper answers ok with `noField` when it typed nothing. Only text requests set it. */
function assertTyped(response: ResponseFile): void {
  if (response.noField === true) throw new NativeInputRefused("text-no-field");
}

export async function createXCTestInputBridge(
  options: XCTestInputOptions,
): Promise<XCTestInputBridge> {
  if (
    !TOKEN.test(options.token) ||
    !validViewport(options.viewport) ||
    !path.isAbsolute(options.ipcDirectory)
  )
    throw invalid();
  const timeoutMs = options.timeoutMs ?? MAX_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS)
    throw invalid();
  const session = options.session;
  const filesystem = options.filesystem;
  const read = filesystem.read.bind(filesystem);
  const writeAtomic = filesystem.writeAtomic.bind(filesystem);
  const remove = filesystem.remove.bind(filesystem);
  const requestPath = path.join(options.ipcDirectory, "request.json");
  const responsePath = path.join(options.ipcDirectory, "response.json");
  const readyPath = path.join(options.ipcDirectory, "ready.json");
  const token = options.token;
  const now = options.now ?? Date.now;
  const nextSequence = options.nextSequence;
  let viewport = Object.freeze({ ...options.viewport });
  let closed = false;
  let pending: Promise<void> | undefined;
  let gesture: GestureState | undefined;

  session.assertAuthorized("input");
  if (!(await options.verifyTarget(session.signal))) throw denied();
  const ready = parseJson<ReadyFile>(await read(readyPath, MAX_BYTES));
  if (!tokenEqual(ready.token, token) || ready.ready !== true || !validViewport(ready))
    throw denied();

  const settle = async (signal: AbortSignal, deadline: number): Promise<void> => {
    if (signal.aborted) return;
    const remaining = deadline - Date.now();
    if (remaining <= 0) return;
    let resolveWait!: () => void;
    const wait = new Promise<void>((resolve) => {
      resolveWait = resolve;
    });
    let settled = false;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolveWait();
    };
    const timer = setTimeout(finish, Math.min(POLL_MS, remaining));
    signal.addEventListener("abort", finish, { once: true });
    // The signal can be aborted between the check above and this listener.
    if (signal.aborted) finish();
    await wait;
  };

  const waitForResponse = async (sequence: number, signal: AbortSignal): Promise<ResponseFile> => {
    const deadline = Date.now() + timeoutMs;
    while (!signal.aborted && Date.now() <= deadline) {
      let raw: string | null = null;
      try {
        raw = await read(responsePath, MAX_BYTES);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== "ENOENT") throw error;
      }
      if (raw === null) {
        await settle(signal, deadline);
        continue;
      }
      const parsed = parseJson<ResponseFile>(raw);
      // Another target's receipt can never answer this request.
      if (!tokenEqual(parsed.token, token)) throw invalid();
      const answered = parsed.sequence;
      if (
        typeof answered !== "number" ||
        !Number.isSafeInteger(answered) ||
        answered < 0 ||
        answered > sequence
      )
        throw invalid();
      if (answered < sequence) {
        // A receipt for an operation this bridge already answered, left behind
        // by an interrupted attempt. Ignoring it cannot accept untrusted input,
        // and failing on it would reject every later input for the session.
        await settle(signal, deadline);
        continue;
      }
      if (typeof parsed.ok !== "boolean") throw invalid();
      if (!parsed.ok) {
        if (typeof parsed.code !== "string" || !CODE.test(parsed.code)) throw invalid();
        throw new Error(parsed.code);
      }
      if (parsed.width !== undefined || parsed.height !== undefined) {
        if (!validViewport({ width: parsed.width, height: parsed.height })) throw invalid();
      }
      return parsed;
    }
    throw signal.aborted
      ? new Error("IOS_XCTEST_INPUT_CANCELLED")
      : new Error("IOS_XCTEST_INPUT_TIMEOUT");
  };
  let operationController: AbortController | undefined;
  const send = async (raw: unknown): Promise<void> => {
    if (closed || pending) throw new Error("IOS_XCTEST_INPUT_BUSY");
    session.assertAuthorized("input");
    const live = options.currentViewport?.();
    if (live && validViewport(live)) viewport = Object.freeze({ ...live });
    const envelope = readEnvelope(raw);
    const input = session.sendInput(raw);
    if (input.kind === "touch" && input.pointerId !== 0) throw invalid();
    if (
      input.kind === "touch" &&
      (!validPoint(input.x, viewport.width) || !validPoint(input.y, viewport.height))
    )
      throw invalid();
    if (
      input.kind === "swipe" &&
      (![input.x1, input.x2].every((value) => validPoint(value, viewport.width)) ||
        ![input.y1, input.y2].every((value) => validPoint(value, viewport.height)))
    )
      throw invalid();
    if (input.kind === "touch" && input.action === "down") {
      gesture = {
        startX: input.x,
        startY: input.y,
        x: input.x,
        y: input.y,
        startedAt: now(),
      };
      return;
    }
    if (input.kind === "touch" && input.action === "move") {
      if (!gesture) throw invalid();
      gesture = { ...gesture, x: input.x, y: input.y };
      return;
    }
    const signal = session.signal;
    operationController = new AbortController();
    pending = (async () => {
      const operationSignal = AbortSignal.any([signal, operationController!.signal]);
      session.assertAuthorized("input");
      if (!(await options.verifyTarget(operationSignal))) throw denied();
      if (closed || operationSignal.aborted) throw new Error("IOS_XCTEST_INPUT_CANCELLED");
      const built = inputPayload(input, gesture, viewport, now());
      if (built.clearsGesture) gesture = undefined;
      const payload = built.payload;
      const sequence = nextSequence ? nextSequence() : envelope.sequence;
      if (!Number.isSafeInteger(sequence) || sequence < 0) throw invalid();
      const request = boundedJson({ token, sequence, input: payload });
      await remove(responsePath);
      if (closed || operationSignal.aborted) throw new Error("IOS_XCTEST_INPUT_CANCELLED");
      await writeAtomic(requestPath, request);
      const response = await waitForResponse(sequence, operationSignal);
      if (!(await options.verifyTarget(operationSignal))) throw denied();
      session.assertAuthorized("input");
      assertTyped(response);
      if (input.kind === "orientation") {
        if (!validViewport({ width: response.width, height: response.height })) throw invalid();
        if ((input.value === "portrait") !== viewport.height >= viewport.width)
          viewport = Object.freeze({ width: viewport.height, height: viewport.width });
      }
    })();
    try {
      await pending;
    } finally {
      pending = undefined;
      operationController = undefined;
    }
  };
  const stop = async (): Promise<void> => {
    closed = true;
    gesture = undefined;
    operationController?.abort();
    if (pending) await pending.catch(() => {});
    await Promise.all([remove(requestPath), remove(responsePath)]);
  };
  return { sendInput: send, stop };
}
