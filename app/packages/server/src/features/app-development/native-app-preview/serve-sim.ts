/**
 * Live video and fast touch for an Apple Simulator through serve-sim's native addon
 * (https://github.com/EvanBacon/serve-sim, Apache-2.0). It reads the simulator's framebuffer
 * directly and encodes H.264, and it injects touches as HID events. That needs Apple private
 * frameworks (CoreSimulator, SimulatorKit), so it is an optional accelerator: where the addon
 * is absent or fails, the preview keeps its public simctl and XCTest path.
 *
 * The same addon serves an iPhone or iPad, an Apple Watch, and the CarPlay display of an iPhone
 * (selected by its size once baguette has attached the car, see carplay.ts).
 */
import path from "node:path";
import type { NativeEncodedVideoSource } from "./channel.js";
import type { NativeInteractionInput, NativeInteractionSession } from "./interaction.js";
import type { IosTargetInputBridge, IosTargetInputBridgeFactory } from "./ios-runtime.js";
import { createServeSimVideoUnits } from "./serve-sim-video.js";
import type { AndroidVideoAccessUnit } from "./android-video-access-units.js";

export const SERVE_SIM_DIR_ENV = "LYRE_SERVE_SIM_DIR";
export const SERVE_SIM_ADDON = "serve-sim-native.node";
const CODEC_AVCC = 1;
// Frames waiting for the channel. A viewer that cannot keep up gets a fresh key frame, not a backlog.
const MAX_QUEUED_UNITS = 12;
const MOVE_STEP_MS = 16;

/** The addon's surface that this feature uses. */
export interface ServeSimCapture {
  start(): Promise<void>;
  stop(): Promise<void>;
  setPreferredScreenSize(width: number, height: number): Promise<void>;
  subscribe(
    codec: number,
    onFrame: (data: Uint8Array, width: number, height: number, flags: number) => unknown,
  ): Promise<() => void | Promise<void>>;
}
export interface ServeSimHid {
  touch(
    type: "begin" | "move" | "end",
    x: number,
    y: number,
    width: number,
    height: number,
    edge: number,
  ): Promise<boolean | void>;
  button(name: string): Promise<boolean | void>;
  digitalCrown(delta: number): Promise<void>;
  close(): Promise<void>;
}
export interface ServeSimAddon {
  SimCapture: new (udid: string, maxBitrate: number | null) => ServeSimCapture;
  SimHID: new (udid: string, duoHelper: string) => ServeSimHid;
}
export type ServeSimLoader = (file: string) => ServeSimAddon;

/** The addon file this host may load, or undefined where it cannot run (Apple Silicon macOS only). */
export function resolveServeSim(
  environment: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
  architecture: string = process.arch,
): string | undefined {
  const directory = environment[SERVE_SIM_DIR_ENV];
  if (platform !== "darwin" || architecture !== "arm64" || !directory) return undefined;
  return path.posix.isAbsolute(directory) ? path.posix.join(directory, SERVE_SIM_ADDON) : undefined;
}

const defaultLoader: ServeSimLoader = (file) => {
  const module = { exports: {} as Record<string, unknown> };
  process.dlopen(module, file);
  return module.exports as unknown as ServeSimAddon;
};

export type ServeSimScreen = "device" | "carplay";

export interface ServeSimVideoRequest {
  simulatorId: string;
  screen: ServeSimScreen;
  /** The size the lease was admitted for; a frame of any other size ends the stream. */
  viewport: { width: number; height: number };
  /** Encoder limit for the viewer's route; the addon picks its own when absent. */
  maxBitrate?: number;
  signal: AbortSignal;
  deliver(unit: AndroidVideoAccessUnit, signal: AbortSignal): Promise<void>;
}

export interface ServeSim {
  startVideo(request: ServeSimVideoRequest): Promise<NativeEncodedVideoSource>;
  /** Touch, swipe, home and crown go through the addon; text, rotation and the rest stay with `base`. */
  withInput(base: IosTargetInputBridgeFactory): IosTargetInputBridgeFactory;
}

export function createServeSim(options: {
  addonPath: string;
  load?: ServeSimLoader;
  /** True when Xcode's Device Hub has taken the simulator's input, so HID touches are ignored. */
  inputShadowed?(simulatorId: string, signal: AbortSignal): Promise<boolean>;
  now?: () => number;
}): ServeSim {
  let addon: ServeSimAddon | undefined;
  const load = () => (addon ??= (options.load ?? defaultLoader)(options.addonPath));
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  return {
    async startVideo(request) {
      const { SimCapture } = load();
      const capture = new SimCapture(request.simulatorId, request.maxBitrate ?? null);
      if (request.screen === "carplay")
        await capture.setPreferredScreenSize(request.viewport.width, request.viewport.height);
      const controller = new AbortController();
      const signal = AbortSignal.any([request.signal, controller.signal]);
      let queue: AndroidVideoAccessUnit[] = [];
      let wake: (() => void) | undefined;
      let failure: unknown;
      let unsubscribe: (() => void | Promise<void>) | undefined;
      let generation = 0;
      let stopped = false;
      const fail = (error: unknown) => {
        failure ??= error;
        controller.abort();
        wake?.();
      };
      const subscribe = async () => {
        const mine = ++generation;
        const units = createServeSimVideoUnits();
        const next = await capture.subscribe(CODEC_AVCC, (data, width, height) => {
          if (mine !== generation || signal.aborted) return;
          try {
            // The addon reuses its buffer for the next frame, so the bytes are copied here.
            const unit = units.push(new Uint8Array(data), width, height);
            if (!unit) return;
            if (unit.width !== request.viewport.width || unit.height !== request.viewport.height)
              throw new Error("NATIVE_FRAME_INVALID");
            queue.push(unit);
            if (queue.length > MAX_QUEUED_UNITS) {
              // Dropping a delta frame would corrupt what follows. Start over from a new key frame.
              queue = [];
              void resync();
              return;
            }
            wake?.();
          } catch (error) {
            fail(error);
          }
        });
        if (mine !== generation || signal.aborted) {
          await next();
          return;
        }
        unsubscribe = next;
      };
      let resyncing: Promise<void> | undefined;
      const resync = () =>
        (resyncing ??= (async () => {
          const previous = unsubscribe;
          unsubscribe = undefined;
          generation += 1;
          await previous?.();
          if (!signal.aborted) await subscribe();
        })()
          .catch(fail)
          .finally(() => {
            resyncing = undefined;
          }));
      try {
        await subscribe();
        await capture.start();
      } catch (error) {
        generation += 1;
        await unsubscribe?.();
        await capture.stop().catch(() => undefined);
        throw error;
      }
      const stop = () => {
        if (stopped) return;
        stopped = true;
        controller.abort();
        wake?.();
      };
      const done = (async () => {
        try {
          while (!signal.aborted) {
            const unit = queue.shift();
            if (!unit) {
              await new Promise<void>((resolve) => {
                wake = resolve;
                if (queue.length || signal.aborted) resolve();
              });
              wake = undefined;
              continue;
            }
            await request.deliver(unit, signal);
          }
          if (failure) throw failure;
        } finally {
          generation += 1;
          stopped = true;
          await unsubscribe?.();
          await capture.stop().catch(() => undefined);
        }
      })();
      done.catch(() => undefined);
      return { stop, done };
    },

    withInput(base) {
      return {
        ...base,
        async start(target) {
          const parsed = new Map<unknown, NativeInteractionInput>();
          const session = target.session;
          // The fallback bridge reads the same envelope; one envelope may only be admitted once.
          // It copies the session with a spread, so every member has to be an own property.
          const shared: NativeInteractionSession = Object.defineProperties(
            {} as NativeInteractionSession,
            {
              ...Object.getOwnPropertyDescriptors(session),
              sendInput: {
                enumerable: true,
                value: (envelope: unknown) => parsed.get(envelope) ?? session.sendInput(envelope),
              },
            },
          );
          const fallback = await base.start({ ...target, session: shared });
          let hid: ServeSimHid | undefined;
          const device = () => (hid ??= new (load().SimHID)(target.simulatorId, ""));
          let tail: Promise<void> = Promise.resolve();
          let down: { x: number; y: number } | undefined;
          const size = () => ({
            ...(target.currentViewport?.() ?? target.viewport),
          });
          const point = (x: number, y: number) => {
            const { width, height } = size();
            return {
              x: Math.min(1, Math.max(0, x / width)),
              y: Math.min(1, Math.max(0, y / height)),
              width,
              height,
            };
          };
          let shadowed: Promise<boolean> | undefined;
          // An unreadable answer counts as taken: the safe path is XCTest.
          const touchesIgnored = () =>
            (shadowed ??=
              options.inputShadowed?.(target.simulatorId, session.signal).catch(() => true) ??
              Promise.resolve(false));
          const touch = async (type: "begin" | "move" | "end", x: number, y: number) => {
            const p = point(x, y);
            if ((await device().touch(type, p.x, p.y, p.width, p.height, 0)) === false)
              throw new Error("NATIVE_INPUT_FAILED");
          };
          const handle = async (envelope: unknown) => {
            const input = session.sendInput(envelope);
            parsed.set(envelope, input);
            if (!(await target.verifyTarget(session.signal)))
              throw new Error("NATIVE_TARGET_DENIED");
            session.assertAuthorized("input");
            try {
              // XCTest still reaches a simulator whose direct input Device Hub has taken.
              if ((input.kind === "touch" || input.kind === "swipe") && (await touchesIgnored())) {
                await fallback.sendInput(envelope);
              } else if (input.kind === "touch") {
                if (input.pointerId !== 0) return;
                if (input.action === "down") {
                  down = { x: input.x, y: input.y };
                  await touch("begin", input.x, input.y);
                } else if (input.action === "move") {
                  if (down) await touch("move", input.x, input.y);
                } else if (down) {
                  down = undefined;
                  await touch("end", input.x, input.y);
                }
              } else if (input.kind === "swipe") {
                await touch("begin", input.x1, input.y1);
                const steps = Math.max(
                  2,
                  Math.min(60, Math.round(input.durationMs / MOVE_STEP_MS)),
                );
                for (let step = 1; step < steps; step++) {
                  await wait(input.durationMs / steps);
                  session.assertAuthorized("input");
                  const t = step / steps;
                  await touch(
                    "move",
                    input.x1 + (input.x2 - input.x1) * t,
                    input.y1 + (input.y2 - input.y1) * t,
                  );
                }
                await touch("end", input.x2, input.y2);
              } else if (input.kind === "button" && input.value === "home") {
                await device().button("home");
              } else if (input.kind === "crown") {
                await device().digitalCrown(input.delta);
              } else {
                await fallback.sendInput(envelope);
              }
            } finally {
              parsed.delete(envelope);
            }
            session.assertAuthorized("input");
          };
          const bridge: IosTargetInputBridge = {
            sendInput(envelope) {
              const next = tail.then(() => handle(envelope));
              tail = next.catch(() => undefined);
              return next;
            },
            async stop() {
              await fallback.stop();
              await hid?.close().catch(() => undefined);
            },
          };
          return bridge;
        },
      };
    },
  };
}
