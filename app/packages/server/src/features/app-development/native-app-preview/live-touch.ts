import { createHash } from "node:crypto";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnOwnedPipedProcess, type OwnedPipedProcess } from "../../../utils/project-process.js";
import { runNativeCommand } from "./command.js";
import { nativeToolEnvironment } from "./environment.js";
import { LIVE_TOUCH_SWIFT } from "./live-touch-source.js";

const UDID = /^[0-9a-f-]{36}$/iu;
const READY_TIMEOUT_MS = 10_000;
const COMPILE_TIMEOUT_MS = 120_000;

/** One finger, as it moves. x and y are fractions (0 to 1) of the upright screen. */
export interface LiveTouch {
  down(x: number, y: number): void;
  move(x: number, y: number): void;
  up(x: number, y: number): void;
  /** Resolves false once the helper has died or refused a touch. */
  readonly alive: boolean;
  stop(): void;
}

export interface LiveTouchOptions {
  simulatorId: string;
  /** A host-owned directory the compiled helper is kept in. */
  cacheRoot: string;
  environment: NodeJS.ProcessEnv;
  signal: AbortSignal;
  run?: typeof runNativeCommand;
  spawn?: typeof spawnOwnedPipedProcess;
}

/** Compiles the helper with the user's Xcode, once per version of its source. */
export async function ensureLiveTouchBinary(
  options: Pick<LiveTouchOptions, "cacheRoot" | "environment" | "signal" | "run">,
): Promise<string> {
  const hash = createHash("sha256").update(LIVE_TOUCH_SWIFT).digest("hex").slice(0, 16);
  const directory = path.join(options.cacheRoot, `live-touch-${hash}`);
  const binary = path.join(directory, "amble-live-touch");
  const built = await stat(binary).then(
    (metadata) => metadata.isFile(),
    () => false,
  );
  if (built) return binary;
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const source = path.join(directory, "main.swift");
  const staged = `${binary}.${process.pid}.tmp`;
  await writeFile(source, LIVE_TOUCH_SWIFT, { mode: 0o600 });
  const result = await (options.run ?? runNativeCommand)(
    "xcrun",
    ["swiftc", "-O", "-o", staged, source],
    {
      cwd: directory,
      env: nativeToolEnvironment(options.environment),
      signal: options.signal,
      timeoutMs: COMPILE_TIMEOUT_MS,
      maxOutputBytes: 256 * 1024,
      discardExcessOutput: true,
    },
  );
  if (result.exitCode !== 0) {
    await rm(staged, { force: true });
    throw new Error("IOS_LIVE_TOUCH_BUILD_FAILED");
  }
  await rename(staged, binary);
  return binary;
}

/**
 * Xcode's Device Hub can take over a simulator's input, after which the touch path used here is
 * silently ignored (serve-sim's `repair-input` documents the same state). A simulator Amble just
 * booted for a preview is not taken over; one Device Hub manages is, so it keeps XCTest input.
 */
export async function legacyInputShadowed(
  options: Pick<LiveTouchOptions, "simulatorId" | "environment" | "signal" | "run" | "cacheRoot">,
): Promise<boolean> {
  await mkdir(options.cacheRoot, { recursive: true, mode: 0o700 });
  const result = await (options.run ?? runNativeCommand)(
    "xcrun",
    [
      "simctl",
      "spawn",
      options.simulatorId,
      "notifyutil",
      "-g",
      "com.apple.coredevice.dtuhidd.active",
    ],
    {
      cwd: options.cacheRoot,
      env: nativeToolEnvironment(options.environment),
      signal: options.signal,
      timeoutMs: 10_000,
      maxOutputBytes: 4096,
    },
  );
  // Unreadable counts as shadowed: the safe answer is the XCTest path.
  return result.exitCode !== 0 || !/\b0\s*$/u.test(result.stdout.trim());
}

/** Starts the helper for one simulator; rejects when it cannot reach the simulator's touch input. */
export async function startLiveTouch(options: LiveTouchOptions): Promise<LiveTouch> {
  if (!UDID.test(options.simulatorId)) throw new Error("IOS_LIVE_TOUCH_INVALID");
  if (await legacyInputShadowed(options)) throw new Error("IOS_LIVE_TOUCH_SHADOWED");
  const binary = await ensureLiveTouchBinary(options);
  if (options.signal.aborted) throw new Error("IOS_LIVE_TOUCH_CANCELLED");
  const child: OwnedPipedProcess = (options.spawn ?? spawnOwnedPipedProcess)(
    binary,
    [options.simulatorId],
    { cwd: options.cacheRoot, env: nativeToolEnvironment(options.environment) },
  );
  let alive = true;
  const stop = () => {
    alive = false;
    try {
      child.stdin.end();
    } catch {
      /* already closed */
    }
    void child.stop().catch(() => {});
  };
  child.on("error", () => {
    alive = false;
  });
  child.on("exit", () => {
    alive = false;
  });
  child.stderr.resume();
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => {
    output = `${output}${chunk.toString("utf8")}`.slice(-512);
    if (/error|fatal/u.test(chunk.toString("utf8"))) alive = false;
  });
  options.signal.addEventListener("abort", stop, { once: true });
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (!output.includes("ready")) {
    if (!alive || options.signal.aborted || Date.now() > deadline) {
      stop();
      throw new Error("IOS_LIVE_TOUCH_UNAVAILABLE");
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  const write = (kind: "d" | "m" | "u", x: number, y: number) => {
    if (!alive || !Number.isFinite(x) || !Number.isFinite(y))
      throw new Error("IOS_LIVE_TOUCH_UNAVAILABLE");
    child.stdin.write(`${kind} ${x.toFixed(5)} ${y.toFixed(5)}\n`);
  };
  return {
    down: (x, y) => write("d", x, y),
    move: (x, y) => write("m", x, y),
    up: (x, y) => write("u", x, y),
    get alive() {
      return alive;
    },
    stop,
  };
}

interface PointerInput {
  kind: string;
  action?: string;
  pointerId?: number;
  x?: number;
  y?: number;
}

/**
 * Sends one finger's touches live when the helper is ready, and says when it did not, so the
 * caller keeps its XCTest path. A gesture that began on one path finishes on it.
 */
export function createLiveTouchRouter(
  options: LiveTouchOptions & { screen(): { width: number; height: number } },
) {
  let state: "idle" | "starting" | "ready" | "failed" = "idle";
  let touch: LiveTouch | undefined;
  let gestureIsLive = false;
  const start = () => {
    state = "starting";
    void (async () => {
      try {
        const started = await startLiveTouch(options);
        if (options.signal.aborted) {
          started.stop();
          return;
        }
        touch = started;
        state = "ready";
      } catch {
        state = "failed";
      }
    })();
  };
  return {
    /**
     * True when the input was delivered here. `validate` runs the session's own checks on the
     * input and is called only when it will be delivered here, so XCTest still sees the rest.
     */
    handle(raw: unknown, validate: () => PointerInput): boolean {
      const peek = raw as { kind?: string; action?: string; pointerId?: number } | null;
      if (peek?.kind !== "touch" || peek.pointerId !== 0) return false;
      const { width, height } = options.screen();
      if (peek.action === "down") {
        gestureIsLive = false;
        if (state === "idle") start();
        // A rotated screen needs its touches turned; XCTest already does that.
        if (state !== "ready" || !touch?.alive || height < width) return false;
        gestureIsLive = true;
      }
      if (!gestureIsLive || !touch) return false;
      const input = validate();
      if (input.kind !== "touch" || input.x === undefined || input.y === undefined) return false;
      const x = input.x / width;
      const y = input.y / height;
      try {
        if (input.action === "down") touch.down(x, y);
        else if (input.action === "move") touch.move(x, y);
        else touch.up(x, y);
      } catch {
        state = "failed";
      }
      if (input.action === "up") gestureIsLive = false;
      // A helper that died mid-gesture drops the rest of that gesture rather than replaying it.
      return true;
    },
    stop() {
      touch?.stop();
      touch = undefined;
      state = "failed";
    },
  };
}
