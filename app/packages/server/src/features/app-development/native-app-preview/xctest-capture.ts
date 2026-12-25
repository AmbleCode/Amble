import { timingSafeEqual } from "node:crypto";
import type { IosCaptureOperations } from "./ios-capture.js";
import type { IosHelperElements } from "./screen-elements.js";

const MAX_RESPONSE_BYTES = 16 * 1024;
const TIMEOUT_MS = 3_000;
const POLL_MS = 5;
/** After this many consecutive failures the preview stays on `simctl` screenshots. */
const MAX_FAILURES = 3;

export interface XCTestCaptureFilesystem {
  read(name: string, maxBytes: number): Promise<string>;
  writeAtomic(name: string, contents: string): Promise<void>;
  readFrame(): Promise<Uint8Array>;
}

/** Resolves undefined whenever the caller should take an ordinary `simctl` screenshot instead. */
export type XCTestFrameSource = (signal: AbortSignal) => Promise<Uint8Array | undefined>;

export interface XCTestCaptureOptions {
  filesystem: XCTestCaptureFilesystem;
  token: string;
  /** The helper's lifetime. */
  signal: AbortSignal;
  /** True while an input action occupies the helper. */
  busy(): boolean;
  timeoutMs?: number;
  pollMs?: number;
}

function answers(raw: string, token: string, sequence: number): boolean {
  const value = JSON.parse(raw) as { token?: unknown; sequence?: unknown; ok?: unknown };
  const actual = Buffer.from(typeof value.token === "string" ? value.token : "");
  const expected = Buffer.from(token);
  if (actual.byteLength !== expected.byteLength || !timingSafeEqual(actual, expected))
    throw new Error("IOS_XCTEST_CAPTURE_INVALID");
  // An answer to a request this host already gave up on.
  if (typeof value.sequence === "number" && value.sequence < sequence) return false;
  if (value.sequence !== sequence || value.ok !== true)
    throw new Error("IOS_XCTEST_CAPTURE_FAILED");
  return true;
}

/**
 * Screenshots taken by the already running preview helper through public XCTest APIs, over the
 * same private directory and token as its input. Taking one this way costs roughly a fifth of a
 * `simctl io screenshot`. Target ownership and viewer authority stay with the capture adapter.
 */
export function createXCTestCapture(options: XCTestCaptureOptions): XCTestFrameSource {
  const { filesystem, token, busy } = options;
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  const pollMs = options.pollMs ?? POLL_MS;
  let sequence = 0;
  let failures = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const exchange = async (signal: AbortSignal): Promise<Uint8Array | undefined> => {
    const unavailable = () => signal.aborted || options.signal.aborted;
    if (failures >= MAX_FAILURES || unavailable() || busy()) return undefined;
    const current = ++sequence;
    try {
      await filesystem.writeAtomic(
        "capture-request.json",
        JSON.stringify({ token, sequence: current }),
      );
      const deadline = Date.now() + timeoutMs;
      while (!unavailable()) {
        const raw = await filesystem
          .read("capture-response.json", MAX_RESPONSE_BYTES)
          .catch((error: NodeJS.ErrnoException) => {
            if (error.code === "ENOENT") return undefined;
            throw error;
          });
        if (raw !== undefined && answers(raw, token, current)) {
          const frame = await filesystem.readFrame();
          failures = 0;
          return unavailable() ? undefined : frame;
        }
        if (Date.now() >= deadline) throw new Error("IOS_XCTEST_CAPTURE_TIMEOUT");
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
    } catch {
      // A long typing action can outlast the deadline without the helper being at fault.
      if (!unavailable() && !busy()) failures += 1;
    }
    return undefined;
  };

  // The helper answers one request at a time, and the next one overwrites the frame file.
  return (signal) => {
    const next = queue.then(() => exchange(signal));
    queue = next;
    return next;
  };
}

/**
 * Uses the helper's frame when it belongs to this simulator; every other case keeps the
 * original `simctl` screenshot.
 */
export function preferHelperFrames(
  operations: IosCaptureOperations,
  simulatorId: string,
  frames: XCTestFrameSource | undefined,
): IosCaptureOperations {
  if (!frames) return operations;
  return {
    async screenshot(requested, options) {
      if (requested === simulatorId) {
        const bytes = await frames(options.signal);
        if (bytes) return { exitCode: 0, bytes };
      }
      return operations.screenshot(requested, options);
    },
  };
}

/** Reads the running helper's accessibility tree; rejects when it cannot answer. */
export type XCTestElementSource = (signal: AbortSignal) => Promise<IosHelperElements>;

const ELEMENTS_TIMEOUT_MS = 8_000;
const MAX_ELEMENTS_BYTES = 512 * 1024;

export function createXCTestElements(options: {
  filesystem: Pick<XCTestCaptureFilesystem, "read" | "writeAtomic">;
  token: string;
  signal: AbortSignal;
  busy(): boolean;
  timeoutMs?: number;
  pollMs?: number;
}): XCTestElementSource {
  const { filesystem, token } = options;
  const timeoutMs = options.timeoutMs ?? ELEMENTS_TIMEOUT_MS;
  const pollMs = options.pollMs ?? POLL_MS;
  let sequence = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const exchange = async (signal: AbortSignal): Promise<IosHelperElements> => {
    const unavailable = () => signal.aborted || options.signal.aborted;
    if (unavailable()) throw new Error("IOS_XCTEST_ELEMENTS_CANCELLED");
    if (options.busy()) throw new Error("IOS_XCTEST_ELEMENTS_BUSY");
    const current = ++sequence;
    await filesystem.writeAtomic(
      "elements-request.json",
      JSON.stringify({ token, sequence: current }),
    );
    const deadline = Date.now() + timeoutMs;
    while (!unavailable()) {
      const raw = await filesystem
        .read("elements-response.json", MAX_ELEMENTS_BYTES)
        .catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return undefined;
          throw error;
        });
      if (raw !== undefined && answers(raw, token, current))
        return JSON.parse(raw) as IosHelperElements;
      if (Date.now() >= deadline) throw new Error("IOS_XCTEST_ELEMENTS_TIMEOUT");
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
    throw new Error("IOS_XCTEST_ELEMENTS_CANCELLED");
  };
  return (signal) => {
    const next = queue.then(() => exchange(signal));
    queue = next.catch(() => {});
    return next;
  };
}
