import type {
  NativeInteractionInput,
  NativeInteractionFrame,
  NativeInteractionSession,
} from "./interaction.js";
import { NativeInputRefused, NativeInteractionDenied } from "./interaction.js";
import { androidTextCommands } from "./android-text.js";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";
import { parseAndroidHierarchy, type NativeScreenSnapshot } from "./screen-elements.js";

/** One press of a viewer's crown button (a quarter turn) is one rotary step. */
const ROTARY_STEPS = 4;
const MAX_PNG_BYTES = NATIVE_PREVIEW_MAX_FRAME_BYTES;
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export interface AndroidInteractionTarget {
  readonly serial: string;
  verifyOwnedTarget(signal: AbortSignal): Promise<boolean>;
}
export interface AndroidInteractionOperations {
  run(
    executable: string,
    args: readonly string[],
    options: { signal: AbortSignal; timeoutMs: number },
  ): Promise<{ exitCode: number; stdout: string; stderr: string }>;
  runBinary(
    executable: string,
    args: readonly string[],
    options: { signal: AbortSignal; timeoutMs: number },
  ): Promise<{ exitCode: number; bytes: Uint8Array }>;
}
export interface AndroidInteractionInputEnvelope {
  sessionId: string;
  grantId: string;
  generation: number;
  sequence: number;
  input: NativeInteractionInput;
}
export interface AndroidInteractionCaptureRequest {
  sessionId: string;
  grantId: string;
  generation: number;
  sequence: number;
  width: number;
  height: number;
}
/** Input sent on an open connection to the emulator instead of one adb command each. */
export interface AndroidLiveInput {
  /** Whether touch can be sent now. Asking starts the connection when there is none. */
  ready(): boolean;
  touch(action: "down" | "move" | "up", x: number, y: number, signal?: AbortSignal): Promise<void>;
  /** Puts text `input text` cannot type on the clipboard and pastes it. */
  paste(text: string, signal: AbortSignal): Promise<void>;
  /** Lifts a finger this input left down. */
  release(): void;
}
export interface AndroidInteractionAdapterOptions {
  target: AndroidInteractionTarget;
  operations: AndroidInteractionOperations;
  session: NativeInteractionSession;
  timeoutMs?: number;
  /** Absent or unavailable, input goes through adb alone. */
  live?: AndroidLiveInput;
}
export class AndroidInteractionError extends Error {
  constructor(
    readonly code:
      | "ANDROID_INTERACTION_INVALID"
      | "ANDROID_INTERACTION_BUSY"
      | "ANDROID_INTERACTION_TARGET_DENIED"
      | "ANDROID_INTERACTION_FAILED"
      | "ANDROID_INTERACTION_CANCELLED"
      | "ANDROID_INTERACTION_FRAME_INVALID"
      | "ANDROID_INTERACTION_FRAME_TOO_LARGE",
  ) {
    super(code);
    this.name = "AndroidInteractionError";
  }
}

function stopped(signal: AbortSignal): never {
  throw new AndroidInteractionError(
    signal.aborted ? "ANDROID_INTERACTION_CANCELLED" : "ANDROID_INTERACTION_TARGET_DENIED",
  );
}
function settle(signal: AbortSignal, milliseconds: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(new AndroidInteractionError("ANDROID_INTERACTION_CANCELLED"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}
function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 33 || !PNG_SIGNATURE.every((value, index) => bytes[index] === value))
    return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || String.fromCharCode(...bytes.slice(12, 16)) !== "IHDR")
    return null;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
function sameBinding(
  session: NativeInteractionSession,
  request: { sessionId: string; grantId: string; generation: number },
): void {
  if (
    session.binding.sessionId !== request.sessionId ||
    session.binding.grantId !== request.grantId ||
    session.generation !== request.generation
  )
    throw new NativeInteractionDenied("NATIVE_SESSION_STALE");
}

export function createAndroidInteractionAdapter(options: AndroidInteractionAdapterOptions) {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const serial = options.target.serial;
  const targetVerify = options.target.verifyOwnedTarget.bind(options.target);
  const runOperation = options.operations.run.bind(options.operations);
  const runBinaryOperation = options.operations.runBinary.bind(options.operations);
  const session = options.session;
  const live = options.live;
  /** Whether the gesture in progress went to the live connection; it stays there until it ends. */
  let liveGesture = false;
  if (live) session.signal.addEventListener("abort", () => live.release(), { once: true });
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 120_000 ||
    !/^emulator-[0-9]+$/u.test(serial)
  )
    throw new AndroidInteractionError("ANDROID_INTERACTION_INVALID");
  let busy = false;
  async function checkTarget(signal: AbortSignal): Promise<void> {
    if (signal.aborted) throw new AndroidInteractionError("ANDROID_INTERACTION_CANCELLED");
    let owned: boolean;
    try {
      owned = await targetVerify(signal);
    } catch {
      throw new AndroidInteractionError(
        signal.aborted ? "ANDROID_INTERACTION_CANCELLED" : "ANDROID_INTERACTION_TARGET_DENIED",
      );
    }
    if (!owned) {
      throw new AndroidInteractionError("ANDROID_INTERACTION_TARGET_DENIED");
    }
    if (signal.aborted) {
      throw new AndroidInteractionError("ANDROID_INTERACTION_CANCELLED");
    }
  }
  /** Runs one input as one or more commands, holding the adapter for all of them. */
  async function command(...commands: (readonly string[])[]): Promise<void> {
    if (busy) throw new AndroidInteractionError("ANDROID_INTERACTION_BUSY");
    busy = true;
    try {
      for (const args of commands) await runInput(args);
    } finally {
      busy = false;
    }
  }
  async function runInput(args: readonly string[]): Promise<void> {
    const signal = session.signal;
    await checkTarget(signal);
    session.assertAuthorized("input");
    let result: Awaited<ReturnType<AndroidInteractionOperations["run"]>>;
    try {
      result = await runOperation("adb", ["-s", serial, ...args], { signal, timeoutMs });
    } catch {
      throw new AndroidInteractionError(
        signal.aborted ? "ANDROID_INTERACTION_CANCELLED" : "ANDROID_INTERACTION_FAILED",
      );
    }
    if (signal.aborted) throw new AndroidInteractionError("ANDROID_INTERACTION_CANCELLED");
    await checkTarget(signal);
    session.assertAuthorized("input");
    if (result.exitCode !== 0) throw new AndroidInteractionError("ANDROID_INTERACTION_FAILED");
  }
  /** One live send under the same ownership and grant checks as an adb command. */
  async function liveSend(send: (signal: AbortSignal) => Promise<void>): Promise<void> {
    if (busy) throw new AndroidInteractionError("ANDROID_INTERACTION_BUSY");
    busy = true;
    try {
      const signal = session.signal;
      await checkTarget(signal);
      session.assertAuthorized("input");
      try {
        await send(signal);
      } catch {
        throw new AndroidInteractionError(
          signal.aborted ? "ANDROID_INTERACTION_CANCELLED" : "ANDROID_INTERACTION_FAILED",
        );
      }
      if (signal.aborted) throw new AndroidInteractionError("ANDROID_INTERACTION_CANCELLED");
      await checkTarget(signal);
      session.assertAuthorized("input");
    } finally {
      busy = false;
    }
  }
  async function touch(action: "down" | "move" | "up", x: number, y: number): Promise<void> {
    if (action === "down") liveGesture = live?.ready() === true;
    if (live && liveGesture) {
      if (action === "up") liveGesture = false;
      try {
        await liveSend((signal) => live.touch(action, x, y, signal));
        return;
      } catch (error) {
        // Only a failed send falls back; a lost grant or emulator stays refused.
        if (
          !(error instanceof AndroidInteractionError) ||
          error.code !== "ANDROID_INTERACTION_FAILED"
        )
          throw error;
        liveGesture = false;
      }
    }
    await command(["shell", "input", "motionevent", action.toUpperCase(), String(x), String(y)]);
  }
  async function typeText(text: string): Promise<void> {
    let commands: string[][];
    try {
      commands = androidTextCommands(text);
    } catch (refusal) {
      if (
        !live ||
        !(refusal instanceof NativeInputRefused) ||
        refusal.reason !== "text-unsupported"
      )
        throw refusal;
      try {
        await liveSend((signal) => live.paste(text.replace(/\r\n?/gu, "\n"), signal));
      } catch (error) {
        // No paste means the original refusal stands; the preview stays connected.
        if (error instanceof AndroidInteractionError && error.code === "ANDROID_INTERACTION_FAILED")
          throw refusal;
        throw error;
      }
      return;
    }
    await command(...commands);
  }
  async function sendInput(raw: unknown): Promise<void> {
    const input = session.sendInput(raw);
    switch (input.kind) {
      case "touch":
        if (input.pointerId !== 0) throw new AndroidInteractionError("ANDROID_INTERACTION_INVALID");
        await touch(input.action, input.x, input.y);
        return;
      case "swipe":
        await command([
          "shell",
          "input",
          "swipe",
          String(input.x1),
          String(input.y1),
          String(input.x2),
          String(input.y2),
          String(input.durationMs),
        ]);
        return;
      case "text":
        await typeText(input.text);
        return;
      case "orientation":
        await command([
          "shell",
          "cmd",
          "window",
          "user-rotation",
          "lock",
          input.value === "portrait" ? "0" : "1",
        ]);
        return;
      case "button":
        // Android has no counterpart of Apple's Action button.
        if (input.value !== "home")
          throw new AndroidInteractionError("ANDROID_INTERACTION_INVALID");
        await command(["shell", "input", "keyevent", "KEYCODE_HOME"]);
        return;
      case "crown":
        await command([
          "shell",
          "input",
          "rotaryencoder",
          "scroll",
          "--axis",
          // Android counts the other way: a positive value scrolls back toward the top.
          `SCROLL,${-input.delta * ROTARY_STEPS}`,
        ]);
        return;
      default:
        throw new AndroidInteractionError("ANDROID_INTERACTION_INVALID");
    }
  }
  function validCaptureRequest(request: AndroidInteractionCaptureRequest): boolean {
    return (
      Number.isSafeInteger(request.generation) &&
      Number.isSafeInteger(request.sequence) &&
      request.sequence >= 0 &&
      Number.isSafeInteger(request.width) &&
      request.width >= 1 &&
      request.width <= 7680 &&
      Number.isSafeInteger(request.height) &&
      request.height >= 1 &&
      request.height <= 4320
    );
  }
  async function capturePng(
    signal: AbortSignal,
    request: AndroidInteractionCaptureRequest,
  ): Promise<{
    bytes: Uint8Array;
    dimensions: { width: number; height: number };
  }> {
    let result: Awaited<ReturnType<AndroidInteractionOperations["runBinary"]>> | undefined;
    let dimensions: { width: number; height: number } | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        result = await runBinaryOperation("adb", ["-s", serial, "exec-out", "screencap", "-p"], {
          signal,
          timeoutMs,
        });
      } catch {
        throw new AndroidInteractionError(
          signal.aborted ? "ANDROID_INTERACTION_CANCELLED" : "ANDROID_INTERACTION_FAILED",
        );
      }
      if (signal.aborted) stopped(signal);
      await checkTarget(signal);
      session.assertAuthorized("frame");
      if (result.exitCode !== 0) {
        throw new AndroidInteractionError("ANDROID_INTERACTION_FAILED");
      }
      if (result.bytes.byteLength > MAX_PNG_BYTES) {
        throw new AndroidInteractionError("ANDROID_INTERACTION_FRAME_TOO_LARGE");
      }
      dimensions = pngDimensions(result.bytes);
      if (dimensions?.width === request.width && dimensions.height === request.height) break;
      if (attempt < 2) await settle(signal, 100);
    }
    if (
      !result ||
      !dimensions ||
      dimensions.width !== request.width ||
      dimensions.height !== request.height
    ) {
      throw new AndroidInteractionError("ANDROID_INTERACTION_FRAME_INVALID");
    }
    return { bytes: result.bytes, dimensions };
  }
  async function captureFrame(
    request: AndroidInteractionCaptureRequest,
  ): Promise<NativeInteractionFrame> {
    request = { ...request };
    session.assertAuthorized("frame");
    if (!validCaptureRequest(request))
      throw new AndroidInteractionError("ANDROID_INTERACTION_INVALID");
    sameBinding(session, request);
    if (busy) throw new AndroidInteractionError("ANDROID_INTERACTION_BUSY");
    busy = true;
    try {
      const signal = session.signal;
      await checkTarget(signal);
      session.assertAuthorized("frame");
      const { bytes, dimensions } = await capturePng(signal, request);
      const frame = session.authorizeFrame({
        ...request,
        width: dimensions.width,
        height: dimensions.height,
        codec: "png",
        bytes,
      });
      return frame;
    } finally {
      busy = false;
    }
  }
  /** The accessibility tree of the emulator's screen, read through the same ownership checks. */
  async function describeScreen(): Promise<NativeScreenSnapshot> {
    session.assertAuthorized("frame");
    if (busy) throw new AndroidInteractionError("ANDROID_INTERACTION_BUSY");
    busy = true;
    try {
      const signal = session.signal;
      await checkTarget(signal);
      let result: Awaited<ReturnType<AndroidInteractionOperations["run"]>>;
      try {
        result = await runOperation(
          "adb",
          ["-s", serial, "exec-out", "uiautomator", "dump", "/dev/tty"],
          { signal, timeoutMs },
        );
      } catch {
        throw new AndroidInteractionError(
          signal.aborted ? "ANDROID_INTERACTION_CANCELLED" : "ANDROID_INTERACTION_FAILED",
        );
      }
      if (signal.aborted) stopped(signal);
      await checkTarget(signal);
      session.assertAuthorized("frame");
      if (result.exitCode !== 0 || !result.stdout.includes("<hierarchy"))
        throw new AndroidInteractionError("ANDROID_INTERACTION_FAILED");
      return parseAndroidHierarchy(result.stdout);
    } finally {
      busy = false;
    }
  }
  return {
    sendInput,
    captureFrame,
    describeScreen,
    stop: (reason?: string) => session.stop(reason),
  };
}
