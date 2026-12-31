/**
 * Direct control of a preview Simulator. Xcode's Device Hub takes a Simulator's touch and keyboard
 * input, after which events sent straight to it are silently dropped. Taking the input back clears
 * that flag and restarts the Simulator's input daemon, which closes the apps running in it, and
 * Device Hub can then no longer control that one Simulator. The person chooses whether Amble does
 * this. Adapted from serve-sim's `repair-input` (https://github.com/EvanBacon/serve-sim,
 * Apache-2.0).
 */
import { setTimeout as delay } from "node:timers/promises";
import { runNativeCommand } from "./command.js";

const INPUT_TAKEN_FLAG = "com.apple.coredevice.dtuhidd.active";
// The input daemon and the home screen come back a few seconds after the restart.
const RESTART_SETTLE_MS = 5_000;

export type UiOrientation =
  | "portrait"
  | "portrait_upside_down"
  | "landscape_left"
  | "landscape_right";

const ORIENTATIONS: Record<string, UiOrientation> = {
  Portrait: "portrait",
  "Portrait Upside Down": "portrait_upside_down",
  "Landscape Left": "landscape_left",
  "Landscape Right": "landscape_right",
};

/**
 * A screen's orientation from `simctl io <device> enumerate`. The main screen is `primary`; a
 * folding device's inner one is `primary-1`.
 */
export function parseUiOrientation(text: string, screen = "primary"): UiOrientation | undefined {
  for (const block of text.split(/(?=^\s*\(\d+\)[^\n]*:)/mu)) {
    if (/^\s*Device Name:\s*(\S+)\s*$/mu.exec(block)?.[1] !== screen) continue;
    const name = /^\s*UI Orientation:\s*([^\r\n]+)/mu.exec(block)?.[1]?.trim();
    return name ? ORIENTATIONS[name] : undefined;
  }
  return undefined;
}

export interface SimulatorControlOptions {
  /** The person's setting, read on every use so a change applies to open previews. */
  enabled(): boolean;
  environment: NodeJS.ProcessEnv;
  cwd: string;
  run?: typeof runNativeCommand;
  settleMs?: number;
}

export interface SimulatorControl {
  enabled(): boolean;
  /** True while Device Hub holds the Simulator's input. Unreadable counts as held. */
  held(simulatorId: string, signal: AbortSignal): Promise<boolean>;
  /**
   * Takes the input back when the setting allows. Resolves true when it restarted the input
   * daemon, so the caller has to start the app again.
   */
  take(simulatorId: string, signal: AbortSignal): Promise<boolean>;
  orientation(simulatorId: string, signal: AbortSignal, screen?: string): Promise<UiOrientation>;
  /** Brings the home screen forward without sending input. */
  home(simulatorId: string, signal: AbortSignal): Promise<boolean>;
}

export function createSimulatorControl(options: SimulatorControlOptions): SimulatorControl {
  const run = options.run ?? runNativeCommand;
  const simctl = (args: string[], signal: AbortSignal) =>
    run("xcrun", ["simctl", ...args], {
      cwd: options.cwd,
      env: options.environment,
      signal,
      timeoutMs: 20_000,
      maxOutputBytes: 64 * 1024,
      discardExcessOutput: true,
    });
  const flag = async (simulatorId: string, signal: AbortSignal) => {
    const result = await simctl(
      ["spawn", simulatorId, "notifyutil", "-g", INPUT_TAKEN_FLAG],
      signal,
    );
    return result.exitCode === 0 ? /\s([01])\s*$/u.exec(result.stdout)?.[1] : undefined;
  };
  const taking = new Map<string, Promise<boolean>>();
  return {
    enabled: options.enabled,
    async held(simulatorId, signal) {
      return (await flag(simulatorId, signal)) !== "0";
    },
    take(simulatorId, signal) {
      if (!options.enabled()) return Promise.resolve(false);
      // Two viewers touching at once must not restart the daemon twice.
      let pending = taking.get(simulatorId);
      if (!pending) {
        pending = (async () => {
          if ((await flag(simulatorId, signal)) !== "1") return false;
          // The order matters: the restarted daemon has to start with the flag clear.
          for (const args of [
            ["notifyutil", "-s", INPUT_TAKEN_FLAG, "0"],
            ["launchctl", "kickstart", "-k", "system/com.apple.backboardd"],
          ]) {
            const result = await simctl(["spawn", simulatorId, ...args], signal);
            if (result.exitCode !== 0) return false;
          }
          await delay(options.settleMs ?? RESTART_SETTLE_MS, undefined, { signal });
          return true;
        })().finally(() => taking.delete(simulatorId));
        taking.set(simulatorId, pending);
      }
      return pending;
    },
    async orientation(simulatorId, signal, screen) {
      const result = await simctl(["io", simulatorId, "enumerate"], signal);
      return (result.exitCode === 0 && parseUiOrientation(result.stdout, screen)) || "portrait";
    },
    async home(simulatorId, signal) {
      const result = await simctl(["launch", simulatorId, "com.apple.springboard"], signal);
      return result.exitCode === 0;
    },
  };
}
