import type { NativeInteractionFrame, NativeInteractionSession } from "./interaction.js";
import { NativeInteractionDenied } from "./interaction.js";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";

const MAX_PNG_BYTES = NATIVE_PREVIEW_MAX_FRAME_BYTES;
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const IOS_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export interface IosCaptureTarget {
  readonly simulatorId: string;
  verifyOwnedTarget(signal: AbortSignal): Promise<boolean>;
}

export interface IosCaptureOperations {
  screenshot(
    simulatorId: string,
    options: { signal: AbortSignal; timeoutMs: number; width?: number; height?: number },
  ): Promise<{ exitCode: number; bytes: Uint8Array }>;
}

export interface IosCaptureRequest {
  sessionId: string;
  grantId: string;
  generation: number;
  sequence: number;
  width: number;
  height: number;
}

export interface IosCaptureAdapterOptions {
  target: IosCaptureTarget;
  operations: IosCaptureOperations;
  session: NativeInteractionSession;
  timeoutMs?: number;
  platform?: NodeJS.Platform;
}

export class IosCaptureError extends Error {
  constructor(
    readonly code:
      | "IOS_CAPTURE_INVALID"
      | "IOS_CAPTURE_BUSY"
      | "IOS_CAPTURE_TARGET_DENIED"
      | "IOS_CAPTURE_FAILED"
      | "IOS_CAPTURE_CANCELLED"
      | "IOS_CAPTURE_FRAME_INVALID"
      | "IOS_CAPTURE_FRAME_TOO_LARGE",
  ) {
    super(code);
    this.name = "IosCaptureError";
  }
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 33 || !PNG_SIGNATURE.every((value, index) => bytes[index] === value))
    return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || String.fromCharCode(...bytes.slice(12, 16)) !== "IHDR")
    return null;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function sameBinding(session: NativeInteractionSession, request: IosCaptureRequest): void {
  if (
    session.binding.sessionId !== request.sessionId ||
    session.binding.grantId !== request.grantId ||
    session.generation !== request.generation
  )
    throw new NativeInteractionDenied("NATIVE_SESSION_STALE");
}

export function createIosCaptureAdapter(options: IosCaptureAdapterOptions) {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const targetId = options.target.simulatorId;
  const targetVerify = options.target.verifyOwnedTarget.bind(options.target);
  const screenshot = options.operations.screenshot.bind(options.operations);
  const session = options.session;
  if (
    (options.platform ?? process.platform) !== "darwin" ||
    !IOS_UUID.test(targetId) ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 120_000
  )
    throw new IosCaptureError("IOS_CAPTURE_INVALID");
  let busy = false;
  async function checkTarget(signal: AbortSignal): Promise<void> {
    if (signal.aborted) throw new IosCaptureError("IOS_CAPTURE_CANCELLED");
    let owned: boolean;
    try {
      owned = await targetVerify(signal);
    } catch {
      throw new IosCaptureError(
        signal.aborted ? "IOS_CAPTURE_CANCELLED" : "IOS_CAPTURE_TARGET_DENIED",
      );
    }
    if (!owned) throw new IosCaptureError("IOS_CAPTURE_TARGET_DENIED");
    if (signal.aborted) throw new IosCaptureError("IOS_CAPTURE_CANCELLED");
  }
  /**
   * ADR-0358: the first ownership check runs alongside the screenshot, and a failed check
   * cancels it. Both are awaited, so a cancelled screenshot never overlaps the next capture, and
   * a failed check wins over whatever the screenshot returned.
   */
  async function checkWhileCapturing(
    request: IosCaptureRequest,
    signal: AbortSignal,
  ): Promise<Awaited<ReturnType<IosCaptureOperations["screenshot"]>>> {
    if (signal.aborted) throw new IosCaptureError("IOS_CAPTURE_CANCELLED");
    const cancelScreenshot = new AbortController();
    const firstCheck = checkTarget(signal).catch((error: unknown) => {
      cancelScreenshot.abort();
      throw error;
    });
    const { width, height } = request;
    const shotSignal = AbortSignal.any([signal, cancelScreenshot.signal]);
    const shot = (async () =>
      screenshot(targetId, { signal: shotSignal, timeoutMs, width, height }))();
    const [checked, taken] = await Promise.allSettled([firstCheck, shot]);
    if (checked.status === "rejected") throw checked.reason;
    session.assertAuthorized("frame");
    if (taken.status === "rejected")
      throw new IosCaptureError(signal.aborted ? "IOS_CAPTURE_CANCELLED" : "IOS_CAPTURE_FAILED");
    if (signal.aborted) throw new IosCaptureError("IOS_CAPTURE_CANCELLED");
    return taken.value;
  }
  async function captureFrame(raw: IosCaptureRequest): Promise<NativeInteractionFrame> {
    const request = { ...raw };
    session.assertAuthorized("frame");
    if (
      !Number.isSafeInteger(request.generation) ||
      !Number.isSafeInteger(request.sequence) ||
      request.sequence < 0 ||
      !Number.isSafeInteger(request.width) ||
      request.width < 1 ||
      request.width > 7680 ||
      !Number.isSafeInteger(request.height) ||
      request.height < 1 ||
      request.height > 4320
    )
      throw new IosCaptureError("IOS_CAPTURE_INVALID");
    sameBinding(session, request);
    if (busy) throw new IosCaptureError("IOS_CAPTURE_BUSY");
    busy = true;
    try {
      const signal = session.signal;
      const result = await checkWhileCapturing(request, signal);
      // This check starts after the screenshot finished, so it covers the frame (ADR-0358).
      await checkTarget(signal);
      session.assertAuthorized("frame");
      if (result.exitCode !== 0) throw new IosCaptureError("IOS_CAPTURE_FAILED");
      if (result.bytes.byteLength > MAX_PNG_BYTES)
        throw new IosCaptureError("IOS_CAPTURE_FRAME_TOO_LARGE");
      // The screen can differ from what the viewer asked for: it did not turn, or a folding
      // device was opened. Send what it shows; the frame carries its own size.
      const dimensions = pngDimensions(result.bytes);
      if (!dimensions) throw new IosCaptureError("IOS_CAPTURE_FRAME_INVALID");
      return session.authorizeFrame({
        ...request,
        width: dimensions.width,
        height: dimensions.height,
        codec: "png",
        bytes: result.bytes,
      });
    } finally {
      busy = false;
    }
  }
  return { captureFrame, stop: (reason?: string) => session.stop(reason) };
}
