/**
 * CarPlay for an iPhone Simulator lease, through the bundled baguette helper
 * (https://github.com/tddworks/baguette, Apache-2.0). Xcode 27 has no simulator
 * CarPlay of its own. baguette uses Apple private frameworks, so it is used for
 * CarPlay only: the phone screen keeps the public simctl and XCTest path.
 */
import { rm } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { spawnOwnedPipedProcess } from "../../../utils/project-process.js";
import { runNativeCommand } from "./command.js";
import { NativeInputRefused, type NativeInteractionInput } from "./interaction.js";
import type { IosTargetInputBridge, IosTargetInputBridgeFactory } from "./ios-runtime.js";

export const BAGUETTE_DIR_ENV = "AMBLE_BAGUETTE_DIR";
const ACK_TIMEOUT_MS = 10_000;
// A simulator that has only just booted can be too slow to answer baguette's first query.
const ATTACH_ATTEMPTS = 3;
const ATTACH_RETRY_MS = 15_000;
// CarPlay's navigation bar swallows a tap that does not say it is on the top edge.
const TOP_BAND = 0.2;

/**
 * The bundled helper, or undefined where this host cannot run it. The desktop app
 * names the directory only when it ships the executable.
 */
export function resolveBaguette(
  environment: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
  architecture: string = process.arch,
): string | undefined {
  const directory = environment[BAGUETTE_DIR_ENV];
  if (platform !== "darwin" || architecture !== "arm64" || !directory) return undefined;
  return path.isAbsolute(directory) ? path.join(directory, "Baguette") : undefined;
}

export interface CarPlayScreen {
  /** Puts a car on the simulator's external display. */
  attach(input: {
    simulatorId: string;
    scratchRoot: string;
    signal: AbortSignal;
    timeoutMs: number;
  }): Promise<void>;
  input: IosTargetInputBridgeFactory;
}

interface Point {
  x: number;
  y: number;
}
interface Size {
  width: number;
  height: number;
}

function tap(at: Point, size: Size) {
  return {
    type: "tap",
    x: at.x,
    y: at.y,
    ...size,
    ...(at.y < size.height * TOP_BAND ? { edge: "top" } : {}),
  };
}

function swipe(from: Point, to: Point, size: Size, durationMs: number) {
  return {
    type: "swipe",
    startX: from.x,
    startY: from.y,
    endX: to.x,
    endY: to.y,
    ...size,
    duration: Math.min(30_000, Math.max(1, durationMs)) / 1000,
  };
}

function assertInside(point: Point, size: Size): void {
  if (point.x >= size.width || point.y >= size.height)
    throw new Error("NATIVE_CARPLAY_INPUT_INVALID");
}

export function createCarPlayScreen(options: {
  executable: string;
  environment: NodeJS.ProcessEnv;
  run?: typeof runNativeCommand;
  spawn?: typeof spawnOwnedPipedProcess;
  retryMs?: number;
}): CarPlayScreen {
  const run = options.run ?? runNativeCommand;
  const spawn = options.spawn ?? spawnOwnedPipedProcess;
  const env = { ...options.environment };
  const cwd = path.dirname(options.executable);
  return {
    async attach({ simulatorId, scratchRoot, signal, timeoutMs }) {
      // Asking baguette for one CarPlay frame is what attaches the car.
      const frame = path.join(scratchRoot, "carplay-attach.png");
      try {
        for (let attempt = 1; ; attempt += 1) {
          const result = await run(
            options.executable,
            ["screenshot", "--udid", simulatorId, "--display", "carplay", "--output", frame],
            { cwd, env, signal, timeoutMs, maxOutputBytes: 64 * 1024 },
          );
          if (result.exitCode === 0) return;
          if (attempt >= ATTACH_ATTEMPTS) throw new Error("NATIVE_CARPLAY_UNAVAILABLE");
          await delay(options.retryMs ?? ATTACH_RETRY_MS, undefined, { signal });
        }
      } finally {
        await rm(frame, { force: true });
      }
    },
    input: {
      async start(target): Promise<IosTargetInputBridge> {
        const { session } = target;
        session.assertAuthorized("input");
        const child = spawn(
          options.executable,
          [
            "input",
            "--udid",
            target.simulatorId,
            "--display",
            "carplay",
            "--require-existing-display",
          ],
          { cwd, env },
        );
        const answers: Array<(line: string | undefined) => void> = [];
        let exited = false;
        const fail = () => {
          exited = true;
          for (const answer of answers.splice(0)) answer(undefined);
        };
        child.on("error", fail);
        child.on("exit", fail);
        child.stdin?.on("error", fail);
        child.stderr?.resume();
        createInterface({ input: child.stdout! }).on("line", (line) => answers.shift()?.(line));
        const send = async (gesture: object): Promise<void> => {
          if (exited) throw new Error("NATIVE_CARPLAY_INPUT_FAILED");
          let timer: NodeJS.Timeout | undefined;
          const line = await new Promise<string | undefined>((resolve) => {
            answers.push(resolve);
            timer = setTimeout(() => {
              // A late answer would be read as the next gesture's, so the session ends here.
              fail();
              void child.stop().catch(() => {});
            }, ACK_TIMEOUT_MS);
            child.stdin!.write(`${JSON.stringify(gesture)}\n`);
          });
          clearTimeout(timer);
          let ok = false;
          try {
            ok = (JSON.parse(line ?? "") as { ok?: unknown }).ok === true;
          } catch {
            ok = false;
          }
          if (!ok) throw new Error("NATIVE_CARPLAY_INPUT_FAILED");
        };
        let start: (Point & { at: number }) | undefined;
        let tail: Promise<void> = Promise.resolve();
        const handle = async (envelope: unknown) => {
          const input: NativeInteractionInput = session.sendInput(envelope);
          const size = { ...(target.currentViewport?.() ?? target.viewport) };
          // A car's screen takes one finger and has no keyboard, rotation or buttons here.
          if (input.kind === "text") throw new NativeInputRefused("text-unsupported");
          if (input.kind !== "touch" && input.kind !== "swipe") return;
          let gesture: object;
          if (input.kind === "swipe") {
            const from = { x: input.x1, y: input.y1 };
            const to = { x: input.x2, y: input.y2 };
            assertInside(from, size);
            assertInside(to, size);
            gesture = swipe(from, to, size, input.durationMs);
          } else {
            if (input.pointerId !== 0) return;
            assertInside(input, size);
            if (input.action === "down") {
              start = { x: input.x, y: input.y, at: Date.now() };
              return;
            }
            if (input.action === "move" || !start) return;
            const from = start;
            start = undefined;
            gesture =
              Math.hypot(input.x - from.x, input.y - from.y) < 8
                ? tap(input, size)
                : swipe(from, input, size, Date.now() - from.at);
          }
          if (!(await target.verifyTarget(session.signal))) throw new Error("NATIVE_TARGET_DENIED");
          session.assertAuthorized("input");
          await send(gesture);
        };
        return {
          sendInput(envelope) {
            const next = tail.then(() => handle(envelope));
            tail = next.catch(() => {});
            return next;
          },
          async stop() {
            fail();
            await child.stop();
          },
        };
      },
    },
  };
}
