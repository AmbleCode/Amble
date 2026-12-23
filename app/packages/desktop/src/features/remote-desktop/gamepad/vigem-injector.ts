import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { GAMEPAD_HOST_SLOTS, type GamepadState } from "@getpaseo/protocol/desktop-gamepad-channel";
import type { GamepadInjector } from "./host-link.js";
import { vigemHelperPowerShell } from "./vigem-helper-script.js";

/** Environment variable naming a dynamic `ViGEmClient.dll`. Never bundled by Amble. */
export const VIGEM_CLIENT_DLL_ENV = "AMBLE_VIGEM_CLIENT_DLL";

/** The pieces of a child process the backend uses; a test supplies a fake. */
export interface ViGEmHelperProcess {
  stdin: { write(chunk: string): unknown; end?(): unknown };
  stdout?: { on(event: "data", listener: (chunk: unknown) => void): unknown } | null;
  on?(event: "exit" | "error", listener: () => void): unknown;
  kill?(): unknown;
}

export interface ViGEmBackendOptions {
  platform?: NodeJS.Platform;
  /** Path to ViGEmClient.dll. Defaults to the environment variable. */
  dllPath?: string | undefined;
  fileExists?: (path: string) => boolean;
  /** Test seam; production runs the compiled helper under Windows PowerShell. */
  spawnHelper?: (dllPath: string, probe: boolean) => ViGEmHelperProcess;
  probeTimeoutMs?: number;
  /** How long a positive and a negative answer are reused. */
  cacheMs?: { yes: number; no: number };
  nowMs?: () => number;
}

export interface ViGEmBackend {
  /** True only when the DLL exists and the driver answered a connect. Never throws. */
  available(): Promise<boolean>;
  createInjector(): GamepadInjector | null;
  /** The helper reports the game's rumble requests. */
  readonly rumble: true;
}

function spawnPowerShell(dllPath: string, probe: boolean): ViGEmHelperProcess {
  const script = vigemHelperPowerShell(dllPath, probe);
  return spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
  ) as unknown as ViGEmHelperProcess;
}

function lines(child: ViGEmHelperProcess, onLine: (line: string) => void) {
  let pending = "";
  child.stdout?.on("data", (chunk) => {
    pending += String(chunk);
    if (pending.length > 4096) pending = "";
    let at = pending.indexOf("\n");
    while (at >= 0) {
      onLine(pending.slice(0, at).trim());
      pending = pending.slice(at + 1);
      at = pending.indexOf("\n");
    }
  });
}

export function createViGEmBackend(options: ViGEmBackendOptions = {}): ViGEmBackend {
  const platform = options.platform ?? process.platform;
  const dllPath = options.dllPath ?? process.env[VIGEM_CLIENT_DLL_ENV];
  const exists = options.fileExists ?? existsSync;
  const start = options.spawnHelper ?? spawnPowerShell;
  const timeoutMs = options.probeTimeoutMs ?? 8_000;
  const cache = options.cacheMs ?? { yes: 30_000, no: 10_000 };
  const now = options.nowMs ?? Date.now;
  let cached: { at: number; value: boolean } | undefined;
  let inFlight: Promise<boolean> | undefined;

  const usable = (): string | null =>
    platform === "win32" && dllPath && exists(dllPath) ? dllPath : null;

  const ask = (path: string): Promise<boolean> => {
    let resolve!: (value: boolean) => void;
    const promise = new Promise<boolean>((done) => {
      resolve = done;
    });
    let child: ViGEmHelperProcess | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        child?.kill?.();
      } catch {
        // The probe process is already gone.
      }
      resolve(value);
    };
    try {
      timer = setTimeout(() => finish(false), timeoutMs);
      child = start(path, true);
      lines(child, (line) => {
        if (line === "ready") finish(true);
        else if (line.startsWith("unavailable")) finish(false);
      });
      child.on?.("error", () => finish(false));
      child.on?.("exit", () => finish(false));
    } catch {
      finish(false);
    }
    return promise;
  };

  return {
    rumble: true,
    available: async () => {
      try {
        const path = usable();
        if (!path) return false;
        if (cached && now() - cached.at < (cached.value ? cache.yes : cache.no))
          return cached.value;
        inFlight ??= ask(path).finally(() => {
          inFlight = undefined;
        });
        const value = await inFlight;
        cached = { at: now(), value };
        return value;
      } catch {
        return false;
      }
    },
    createInjector: () => {
      const path = usable();
      if (!path) return null;
      let child: ViGEmHelperProcess;
      try {
        child = start(path, false);
      } catch {
        return null;
      }
      let alive = true;
      const rumbleListeners = new Set<(pad: number, low: number, high: number) => void>();
      const gone = () => {
        alive = false;
        // A helper that died cannot be trusted by the next probe either.
        cached = undefined;
      };
      child.on?.("exit", gone);
      child.on?.("error", gone);
      lines(child, (line) => {
        if (line.startsWith("unavailable")) {
          gone();
          return;
        }
        const rumble = /^r (\d+) (\d+) (\d+)$/.exec(line);
        if (!rumble) return;
        const pad = Number(rumble[1]);
        const low = Number(rumble[2]);
        const high = Number(rumble[3]);
        if (pad < GAMEPAD_HOST_SLOTS && low <= 255 && high <= 255)
          for (const listener of Array.from(rumbleListeners)) listener(pad, low, high);
      });
      const write = (line: string) => {
        if (!alive) return;
        try {
          child.stdin.write(`${line}\n`);
        } catch {
          gone();
        }
      };
      return {
        plug: (pad) => {
          // The helper confirms nothing per pad; `available()` already proved the driver.
          if (!alive || pad < 0 || pad >= GAMEPAD_HOST_SLOTS) return false;
          write(`p ${pad}`);
          return true;
        },
        update: (pad: number, state: GamepadState) =>
          write(
            `u ${pad} ${state.buttons} ${state.lt} ${state.rt} ${state.lx} ${state.ly} ${state.rx} ${state.ry}`,
          ),
        unplug: (pad) => write(`x ${pad}`),
        onRumble: (listener) => {
          rumbleListeners.add(listener);
          return () => rumbleListeners.delete(listener);
        },
        close: () => {
          write("q");
          alive = false;
          try {
            child.stdin.end?.();
          } catch {
            // Closing stdin is how a dead parent is detected too.
          }
        },
      };
    },
  };
}
