/**
 * Live video and fast touch for an Apple Simulator through serve-sim's native addon
 * (https://github.com/EvanBacon/serve-sim, Apache-2.0). It reads the simulator's framebuffer
 * directly and encodes H.264, and it injects touches as HID events. That needs Apple private
 * frameworks (CoreSimulator, SimulatorKit), so it is an optional accelerator: where the addon
 * is absent or fails, the preview keeps its public simctl and XCTest path.
 *
 * The same addon serves an iPhone or iPad, an Apple Watch, and the CarPlay display of an iPhone
 * (selected by its size once baguette has attached the car, see carplay.ts). An iPhone Duo also
 * needs serve-sim's guest helper to fold and turn (see duo.ts).
 */
import path from "node:path";
import { DUO_PANELS, duoPoseOf, launchableHelper, type DuoPose } from "./duo.js";
import type { NativeEncodedVideoSource } from "./channel.js";
import type { NativeInteractionInput, NativeInteractionSession } from "./interaction.js";
import type { IosTargetInputBridge, IosTargetInputBridgeFactory } from "./ios-runtime.js";
import { createServeSimVideoUnits } from "./serve-sim-video.js";
import type { AndroidVideoAccessUnit } from "./android-video-access-units.js";
import type { UiOrientation } from "./simulator-control.js";

export const SERVE_SIM_DIR_ENV = "LYRE_SERVE_SIM_DIR";
export const SERVE_SIM_ADDON = "serve-sim-native.node";
const CODEC_AVCC = 1;
// Frames waiting for the channel. A viewer that cannot keep up gets a fresh key frame, not a backlog.
const MAX_QUEUED_UNITS = 12;
/** How many undelivered units pause the encoder. */
const ENCODER_HOLD_UNITS = 3;
const MOVE_STEP_MS = 16;
// How long one answer about who holds the input, and which way the screen is turned, is used.
const SCREEN_CHECK_MS = 2_000;
// A gesture that starts this close to the bottom is a swipe on the home indicator.
const HOME_EDGE_BAND = 0.97;
const EDGE_NONE = 0;
const EDGE_BOTTOM = 3;
// The crown takes SimulatorKit's wheel units; the preview sends fractions of a turn.
const CROWN_UNITS = 120;
/** The vendor usage the guest helper takes for Action (Baguette's `ButtonUsage`). */
const DUO_ACTION_PRESS = { page: 0xff00, usage: 0x66 };
// The Watch has no home screen app to reopen: its crown press is this consumer-page button.
const WATCH_CROWN_PRESS = { page: 0x0c, usage: 0x40 } as const;
const ORIENTATION_PORTRAIT = 1;
const ORIENTATION_LANDSCAPE_LEFT = 3;

/** Turns a point on the upright screen into the panel's own, which does not turn. */
function panelPoint(orientation: UiOrientation, x: number, y: number) {
  if (orientation === "landscape_left") return { x: y, y: 1 - x };
  if (orientation === "landscape_right") return { x: 1 - y, y: x };
  if (orientation === "portrait_upside_down") return { x: 1 - x, y: 1 - y };
  return { x, y };
}

// The panel edge (1 left, 2 top, 3 bottom, 4 right) under the upright screen's bottom edge.
const BOTTOM_EDGE: Record<UiOrientation, number> = {
  portrait: EDGE_BOTTOM,
  portrait_upside_down: 2,
  landscape_left: 4,
  landscape_right: 1,
};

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
  buttonHid?(page: number, usage: number, phase: "press"): Promise<boolean | void>;
  orientation?(value: number): Promise<boolean | void>;
  digitalCrown(delta: number): Promise<void>;
  /** Folds an iPhone Duo from a hinge angle to a named pose, through the guest helper. */
  pose?(name: "closed" | "open", fromDegrees: number): Promise<boolean | void>;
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
  /** Touch, swipe, buttons, crown and rotation go through the addon; the rest stays with `base`. */
  withInput(base: IosTargetInputBridgeFactory): IosTargetInputBridgeFactory;
}

export function createServeSim(options: {
  addonPath: string;
  load?: ServeSimLoader;
  /** True when Xcode's Device Hub has taken the simulator's input, so HID touches are ignored. */
  inputShadowed?(simulatorId: string, signal: AbortSignal): Promise<boolean>;
  /** Which way a screen is turned. Without it the screen is taken to be upright. */
  orientation?(simulatorId: string, signal: AbortSignal, screen?: string): Promise<UiOrientation>;
  /** serve-sim's guest helper, where bundled: folds and turns an iPhone Duo. */
  duoHelper?: string;
  /**
   * Shows the home screen without pressing a button. A Duo's Home button goes through the guest
   * helper, which can crash the Simulator's input service.
   */
  goHome?(simulatorId: string, signal: AbortSignal): Promise<boolean>;
  launchable?(helper: string): Promise<string>;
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
      /** The addon encodes no further frame until the promise it was handed settles. */
      let held: { promise: Promise<void>; release: () => void } | undefined;
      const holdEncoder = () => {
        if (!held) {
          let release!: () => void;
          const promise = new Promise<void>((resolve) => (release = resolve));
          held = { promise, release };
        }
        return held.promise;
      };
      // Also before every unsubscribe: the addon may be waiting on this promise.
      const releaseEncoder = () => {
        held?.release();
        held = undefined;
      };
      signal.addEventListener("abort", releaseEncoder, { once: true });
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
            const { width: w, height: h } = request.viewport;
            const upright = unit.width === w && unit.height === h;
            // A turned phone or tablet still sends its panel's own shape; the viewer turns it.
            const turned = request.screen === "device" && unit.width === h && unit.height === w;
            if (!upright && !turned) throw new Error("NATIVE_FRAME_INVALID");
            queue.push(unit);
            if (queue.length > MAX_QUEUED_UNITS) {
              // Dropping a delta frame would corrupt what follows. Start over from a new key frame.
              queue = [];
              releaseEncoder();
              void resync();
              return;
            }
            wake?.();
            // Holding here drops frames before they are encoded, which corrupts nothing.
            if (queue.length >= ENCODER_HOLD_UNITS) return holdEncoder();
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
          releaseEncoder();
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
        releaseEncoder();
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
            if (queue.length < ENCODER_HOLD_UNITS) releaseEncoder();
            await request.deliver(unit, signal);
          }
          if (failure) throw failure;
        } finally {
          generation += 1;
          stopped = true;
          releaseEncoder();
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
          const foldable = target.foldable === true;
          // Only a Duo needs the helper, and making it launchable runs `codesign`.
          const helper =
            foldable && options.duoHelper
              ? await (options.launchable ?? launchableHelper)(options.duoHelper)
              : "";
          const device = () => (hid ??= new (load().SimHID)(target.simulatorId, helper));
          let tail: Promise<void> = Promise.resolve();
          const watch = target.platform === "watchos";
          const size = () => ({
            ...(target.currentViewport?.() ?? target.viewport),
          });
          const duoPose = (): DuoPose | undefined => (foldable ? duoPoseOf(size()) : undefined);
          interface Screen {
            at: number;
            pose: DuoPose | undefined;
            ignored: boolean;
            orientation: UiOrientation;
          }
          let screen: Screen | undefined;
          const now = options.now ?? Date.now;
          // Asked again as gestures start: Device Hub can take the input while a preview is open.
          const readScreen = async (): Promise<Screen> => {
            const pose = duoPose();
            if (screen && screen.pose === pose && now() - screen.at < SCREEN_CHECK_MS)
              return screen;
            const held = async (): Promise<boolean> =>
              // An unreadable answer counts as taken: the safe path is XCTest.
              (await options
                .inputShadowed?.(target.simulatorId, session.signal)
                .catch(() => true)) ?? false;
            const turned = async (): Promise<UiOrientation> => {
              if (watch) return "portrait";
              const answer = await options
                .orientation?.(
                  target.simulatorId,
                  session.signal,
                  pose === "open" ? "primary-1" : "primary",
                )
                .catch(() => undefined);
              const reported = answer ?? "portrait";
              // The inner panel is mounted sideways: a wide picture cannot be an upright panel.
              const { width, height } = size();
              return pose === "open" && width > height && !reported.startsWith("landscape")
                ? "landscape_left"
                : reported;
            };
            const [ignored, orientation] = await Promise.all([held(), turned()]);
            const next: Screen = { at: now(), pose, ignored, orientation };
            screen = next;
            return next;
          };
          /** The finger that is down: how its gesture is being delivered. */
          let finger: { orientation: UiOrientation; edge: number; fallback: boolean } | undefined;
          const gesture = (on: Screen, y: number) => ({
            orientation: on.orientation,
            edge:
              !watch && y / size().height >= HOME_EDGE_BAND
                ? BOTTOM_EDGE[on.orientation]
                : EDGE_NONE,
            fallback: on.ignored,
          });
          const touch = async (
            type: "begin" | "move" | "end",
            x: number,
            y: number,
            on: { orientation: UiOrientation; edge: number },
          ) => {
            const { width, height } = size();
            const clamp = (value: number) => Math.min(1, Math.max(0, value));
            const p = panelPoint(on.orientation, clamp(x / width), clamp(y / height));
            const turned = on.orientation.startsWith("landscape");
            const pose = duoPose();
            // A Duo's touch screen is chosen by the panel's exact size.
            const panel = pose
              ? DUO_PANELS[pose]
              : { width: turned ? height : width, height: turned ? width : height };
            const sent = await device().touch(type, p.x, p.y, panel.width, panel.height, on.edge);
            if (sent === false) throw new Error("NATIVE_INPUT_FAILED");
          };
          const delivered = (sent: boolean | void) => {
            if (sent === false) throw new Error("NATIVE_INPUT_FAILED");
          };
          type Input<K> = Extract<NativeInteractionInput, { kind: K }>;
          const directTouch = async (input: Input<"touch">): Promise<boolean> => {
            if (input.action === "down" && input.pointerId === 0) {
              finger = gesture(await readScreen(), input.y);
              if (!finger.fallback) await touch("begin", input.x, input.y, finger);
              return !finger.fallback;
            }
            if (!finger) return !(await readScreen()).ignored;
            if (finger.fallback) return false;
            if (input.pointerId !== 0 || input.action === "down") return true;
            const current = finger;
            if (input.action === "up") finger = undefined;
            await touch(input.action === "up" ? "end" : "move", input.x, input.y, current);
            return true;
          };
          const directSwipe = async (input: Input<"swipe">, on: Screen): Promise<void> => {
            const current = gesture(on, input.y1);
            await touch("begin", input.x1, input.y1, current);
            const steps = Math.max(2, Math.min(60, Math.round(input.durationMs / MOVE_STEP_MS)));
            for (let step = 1; step < steps; step++) {
              await wait(input.durationMs / steps);
              session.assertAuthorized("input");
              const t = step / steps;
              await touch(
                "move",
                input.x1 + (input.x2 - input.x1) * t,
                input.y1 + (input.y2 - input.y1) * t,
                current,
              );
            }
            await touch("end", input.x2, input.y2, current);
          };
          const duoHome = foldable ? options.goHome : undefined;
          /** A Duo's Action button is pressed by its guest helper, as a fold is. */
          const duoAction = foldable && Boolean(options.duoHelper);
          /**
           * What goes ahead with Device Hub on: a Duo's rotation and Action through its guest
           * helper, and its Home, which presses nothing.
           */
          const unblockable = (input: NativeInteractionInput): boolean =>
            (input.kind === "orientation" && foldable && Boolean(options.duoHelper)) ||
            (input.kind === "button" &&
              (input.value === "home" ? duoHome !== undefined : duoAction));
          const directButton = async (input: Input<"button">): Promise<boolean> => {
            if (duoHome && input.value === "home") {
              delivered(await duoHome(target.simulatorId, session.signal));
            } else if (duoAction && input.value === "action") {
              const { page, usage } = DUO_ACTION_PRESS;
              delivered(await device().buttonHid?.(page, usage, "press"));
            } else if (!watch) {
              if (input.value !== "home") return false;
              delivered(await device().button("home"));
            } else if (input.value === "action") {
              delivered(await device().button("side_button"));
            } else {
              const { page, usage } = WATCH_CROWN_PRESS;
              delivered(await device().buttonHid?.(page, usage, "press"));
            }
            return true;
          };
          const directRotation = async (input: Input<"orientation">): Promise<boolean> => {
            // Without its guest helper a Duo only turns through XCTest.
            if (foldable && !options.duoHelper) return false;
            const turn = device().orientation?.bind(device());
            if (!turn) return false;
            screen = undefined;
            // A Duo's inner panel is mounted sideways: it shows tall when the device is turned.
            const sideways = input.value === (duoPose() === "open" ? "portrait" : "landscape");
            const value = sideways ? ORIENTATION_LANDSCAPE_LEFT : ORIENTATION_PORTRAIT;
            delivered(await turn(value));
            return true;
          };
          const directFold = async (input: Input<"fold">): Promise<void> => {
            if (!foldable || !options.duoHelper) throw new Error("NATIVE_INPUT_FAILED");
            finger = undefined;
            screen = undefined;
            const from = duoPose() === "open" ? 180 : 0;
            const name = input.value === "open" ? "open" : "closed";
            delivered(await device().pose?.(name, from));
          };
          /** XCTest has no Home on a watch and would report success for doing nothing. */
          const leaveToXctest = (input: NativeInteractionInput): false => {
            if (watch && input.kind === "button" && input.value === "home")
              throw new Error("NATIVE_INPUT_FAILED");
            return false;
          };
          /** True when serve-sim took it; false leaves it to the XCTest helper. */
          const direct = async (input: NativeInteractionInput): Promise<boolean> => {
            if (input.kind === "touch") return directTouch(input);
            if (input.kind === "text") return false;
            // XCTest cannot fold, so this never falls back.
            if (input.kind === "fold") {
              await directFold(input);
              return true;
            }
            const on = await readScreen();
            if (on.ignored && !unblockable(input)) return leaveToXctest(input);
            if (input.kind === "swipe") await directSwipe(input, on);
            else if (input.kind === "crown") await device().digitalCrown(input.delta * CROWN_UNITS);
            else if (input.kind === "orientation") return directRotation(input);
            else return directButton(input);
            return true;
          };
          const handle = async (envelope: unknown) => {
            const input = session.sendInput(envelope);
            parsed.set(envelope, input);
            if (!(await target.verifyTarget(session.signal)))
              throw new Error("NATIVE_TARGET_DENIED");
            session.assertAuthorized("input");
            try {
              // XCTest still reaches a simulator whose direct input Device Hub has taken.
              if (!(await direct(input))) await fallback.sendInput(envelope);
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
