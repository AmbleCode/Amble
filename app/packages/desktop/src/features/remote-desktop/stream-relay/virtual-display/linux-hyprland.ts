import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access, constants } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { app } from "electron";
import type { ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { spawn } from "node:child_process";
import type {
  NativeVirtualDisplay,
  NativeVirtualDisplayOptions,
  VirtualDisplayMode,
  VirtualDisplaySelection,
  VirtualDisplayScreen,
} from "./native.js";

type Helper = ChildProcessByStdio<Writable, Readable, null>;
interface Monitor {
  name: string;
  width: number;
  height: number;
  refreshRate: number;
}
const runFile = promisify(execFile);
const MODES = [
  { width: 1280, height: 720, refreshHz: 60 },
  { width: 1920, height: 1080, refreshHz: 60 },
  { width: 2560, height: 1440, refreshHz: 60 },
] as const;

export interface LinuxVirtualDisplayOptions extends NativeVirtualDisplayOptions {
  /** Must prove the named compositor output maps to one exact Electron capture source. */
  resolveExactCaptureScreen?(outputName: string): Promise<string | null>;
  /** Includes a working source-specific video and input path; absent stays unavailable. */
  capturePathReady?(): Promise<boolean>;
  currentDesktop?: string;
  hyprlandSignature?: string;
  helperPath?: string;
  spawnHelper?: (path: string, args: readonly string[]) => Helper;
  runHyprctl?: (args: readonly string[]) => Promise<string>;
  isHelperExecutable?: (path: string) => Promise<boolean>;
  wait?: (milliseconds: number) => Promise<void>;
  /** Deterministic test seam; production uses a fresh random name. */
  newOutputName?: () => string;
}

function helperPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "native-virtual-display", "linux-hyprland-helper.cjs")
    : join(
        app.getAppPath(),
        "src",
        "features",
        "remote-desktop",
        "stream-relay",
        "virtual-display",
        "linux-hyprland-helper.cjs",
      );
}

function validMode(mode: VirtualDisplaySelection): mode is VirtualDisplayMode {
  if ("kind" in mode) return false;
  return MODES.some(
    (entry) =>
      entry.width === mode.width &&
      entry.height === mode.height &&
      entry.refreshHz === mode.refreshHz,
  );
}

function parseMonitors(raw: string): Monitor[] {
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || value.length > 64)
    throw new Error("VIRTUAL_DISPLAY_MONITORS_INVALID");
  return value.flatMap((item: unknown) => {
    if (!item || typeof item !== "object") return [];
    const monitor = item as Record<string, unknown>;
    if (
      typeof monitor.name !== "string" ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(monitor.name) ||
      typeof monitor.width !== "number" ||
      typeof monitor.height !== "number" ||
      typeof monitor.refreshRate !== "number"
    )
      return [];
    return [
      {
        name: monitor.name,
        width: monitor.width,
        height: monitor.height,
        refreshRate: monitor.refreshRate,
      },
    ];
  });
}

/* oxlint-disable promise/no-multiple-resolved -- finish guards racing child, data, and timer events. */
function firstLine(child: Helper): Promise<string | null> {
  return new Promise((resolve) => {
    let text = "";
    let done = false;
    const finish = (value: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.stdout.off("data", onData);
      child.off("exit", onEnd);
      child.off("error", onEnd);
      resolve(value);
    };
    const onEnd = () => finish(null);
    const onData = (chunk: Buffer) => {
      text += chunk.toString("utf8");
      if (text.length > 128) return finish(null);
      if (text.includes("\n")) finish(text.slice(0, text.indexOf("\n")).trim());
    };
    const timer = setTimeout(() => finish(null), 5_000);
    timer.unref?.();
    child.stdout.on("data", onData);
    child.once("exit", onEnd);
    child.once("error", onEnd);
  });
}

function stop(child: Helper): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const finish = (exited: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.off("exit", onExit);
      resolve(exited);
    };
    const onExit = () => finish(true);
    child.once("exit", onExit);
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      finish(child.exitCode !== null || child.signalCode !== null);
    }, 2_000);
    timer.unref?.();
    child.stdin.end();
  });
}
/* oxlint-enable promise/no-multiple-resolved */

/** One named Hyprland output, never a physical output or a Sway-generated name. */
export function createLinuxHyprlandVirtualDisplay(
  options: LinuxVirtualDisplayOptions,
): NativeVirtualDisplay {
  const platform = options.platform ?? process.platform;
  const desktop = options.currentDesktop ?? process.env.XDG_CURRENT_DESKTOP ?? "";
  const signature = options.hyprlandSignature ?? process.env.HYPRLAND_INSTANCE_SIGNATURE ?? "";
  const path = options.helperPath ?? helperPath();
  const launch =
    options.spawnHelper ??
    ((file: string, args: readonly string[]) =>
      spawn(process.execPath, [file, ...args], {
        stdio: ["pipe", "pipe", "ignore"],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      }) as Helper);
  const run =
    options.runHyprctl ??
    (async (args: readonly string[]) => {
      const result = await runFile("hyprctl", [...args], {
        timeout: 3_000,
        maxBuffer: 64 * 1024,
        windowsHide: true,
      });
      return result.stdout;
    });
  const executable =
    options.isHelperExecutable ??
    (async (file: string) => {
      try {
        await access(file, constants.R_OK);
        return true;
      } catch {
        return false;
      }
    });
  const wait =
    options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let owned: {
    ownedId: string;
    screenId: string;
    osScreenId: string;
    outputName: string;
    child: Helper;
    stopping: boolean;
  } | null = null;
  const excluded = new Set<string>();
  const orphanExcluded = new Set<string>();
  let creating = false;
  let closed = false;
  // A failed cleanup is never silently adopted as a physical monitor.
  let orphanedOutputName: string | null = null;
  let orphanBaseline: ReadonlySet<string> | null = null;
  let orphanConfirmed = false;
  let disappearanceTimer: ReturnType<typeof setTimeout> | null = null;

  const monitors = async () => parseMonitors(await run(["-j", "monitors", "all"]));
  const hasOutput = async (name: string) => (await monitors()).some((item) => item.name === name);
  const waitForOutput = async (name: string, present: boolean) => {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      if ((await hasOutput(name)) === present) return true;
      await wait(200);
    }
    return false;
  };
  const mappedCaptureScreen = async (
    outputName: string,
    mode: VirtualDisplayMode,
    before: ReadonlySet<string>,
  ): Promise<string> => {
    if (!(await waitForOutput(outputName, true))) throw new Error("VIRTUAL_DISPLAY_NOT_ENUMERATED");
    const output = (await monitors()).find((item) => item.name === outputName);
    if (
      !output ||
      output.width !== mode.width ||
      output.height !== mode.height ||
      Math.abs(output.refreshRate - mode.refreshHz) > 1
    )
      throw new Error("VIRTUAL_DISPLAY_MODE_MISMATCH");
    const osScreenId = await options.resolveExactCaptureScreen?.(outputName);
    const screens: readonly VirtualDisplayScreen[] = await options.listScreens();
    if (
      !osScreenId ||
      before.has(osScreenId) ||
      !screens.some((screen) => screen.id === osScreenId)
    )
      throw new Error("VIRTUAL_DISPLAY_CAPTURE_NOT_MAPPED");
    return osScreenId;
  };
  const cleanupUnconfirmedCreate = async (
    name: string,
    child: Helper | null,
    confirmed: boolean,
    before: ReadonlySet<string>,
  ): Promise<void> => {
    if (child) await stop(child);
    // The helper normally removes its named output when stdin closes. Its
    // failure can race that removal; use only the generated, previously absent
    // name for a bounded explicit fallback, never a discovered output name.
    try {
      if (confirmed && (await hasOutput(name))) await run(["output", "remove", name]);
      if (await waitForOutput(name, false)) {
        if (orphanedOutputName === name) {
          orphanedOutputName = null;
          orphanBaseline = null;
          orphanConfirmed = false;
          for (const id of orphanExcluded) excluded.delete(id);
          orphanExcluded.clear();
        }
        return;
      }
    } catch {
      /* Keep the orphan tombstone on unknown outcome. */
    }
    orphanedOutputName = name;
    orphanBaseline = before;
    orphanConfirmed = confirmed;
  };
  const clearTimer = () => {
    if (disappearanceTimer) clearTimeout(disappearanceTimer);
    disappearanceTimer = null;
  };
  const watchDisappearance = (current: NonNullable<typeof owned>) => {
    if (closed || disappearanceTimer || owned !== current) return;
    disappearanceTimer = setTimeout(async () => {
      disappearanceTimer = null;
      if (closed || owned !== current) return;
      try {
        if (!(await hasOutput(current.outputName))) {
          excluded.delete(current.osScreenId);
          owned = null;
          options.onUnavailable?.(current.ownedId);
          return;
        }
      } catch {
        /* Unknown is not proof of removal. */
      }
      watchDisappearance(current);
    }, 1_000);
    disappearanceTimer.unref?.();
  };

  return {
    async probe() {
      if (platform !== "linux" || !desktop.split(":").includes("Hyprland") || !signature)
        return { supported: false, reason: "unsupported-platform" };
      if (orphanedOutputName) return { supported: false, reason: "capture-unavailable" };
      if (!(await executable(path))) return { supported: false, reason: "helper-missing" };
      try {
        await monitors();
      } catch {
        return { supported: false, reason: "helper-failed" };
      }
      try {
        if (!options.resolveExactCaptureScreen || !(await options.capturePathReady?.()))
          return { supported: false, reason: "capture-unavailable" };
      } catch {
        return { supported: false, reason: "capture-unavailable" };
      }
      return { supported: true, modes: MODES };
    },
    async create(mode) {
      if (closed || creating || owned || !validMode(mode) || !(await this.probe()).supported)
        throw new Error("VIRTUAL_DISPLAY_UNAVAILABLE");
      const outputName = options.newOutputName?.() ?? `AMBLE-${randomUUID().replace(/-/g, "")}`;
      if (!/^AMBLE-[a-f0-9]{32}$/.test(outputName)) throw new Error("VIRTUAL_DISPLAY_NAME_INVALID");
      creating = true;
      let child: Helper | null = null;
      let confirmed = false;
      let before: ReadonlySet<string> = new Set();
      try {
        if (await hasOutput(outputName)) throw new Error("VIRTUAL_DISPLAY_NAME_COLLISION");
        before = new Set((await options.listScreens()).map((screen) => screen.id));
        child = launch(path, [
          outputName,
          String(mode.width),
          String(mode.height),
          String(mode.refreshHz),
        ]);
        if ((await firstLine(child)) !== "created")
          throw new Error("VIRTUAL_DISPLAY_HELPER_FAILED");
        confirmed = true;
        const osScreenId = await mappedCaptureScreen(outputName, mode, before);
        if (child.exitCode !== null || child.signalCode !== null)
          throw new Error("VIRTUAL_DISPLAY_HELPER_EXITED");
        const ownedId = randomUUID();
        const screenId = `virtual-screen-${ownedId}`;
        const currentChild = child;
        owned = { ownedId, screenId, osScreenId, outputName, child, stopping: false };
        excluded.add(osScreenId);
        const onEnd = () => {
          if (owned?.child !== currentChild || owned.stopping) return;
          const current = owned;
          owned = null;
          orphanedOutputName = current.outputName;
          orphanConfirmed = true;
          // Retire its viewers immediately. Hyprland outputs are not tied to
          // the helper PID, so a child crash is not proof the output vanished.
          options.onUnavailable?.(current.ownedId);
          void cleanupUnconfirmedCreate(current.outputName, null, true, before).then(() => {
            if (!orphanedOutputName) excluded.delete(current.osScreenId);
            return undefined;
          });
        };
        child.once("exit", onEnd);
        child.once("error", onEnd);
        return { ownedId, screenId, osScreenId };
      } catch (error) {
        if (child) await cleanupUnconfirmedCreate(outputName, child, confirmed, before);
        throw error;
      } finally {
        creating = false;
      }
    },
    async destroy(ownedId) {
      if (!owned || owned.ownedId !== ownedId) return false;
      const current = owned;
      current.stopping = true;
      if (!(await stop(current.child))) {
        current.stopping = false;
        return false;
      }
      if (!(await waitForOutput(current.outputName, false))) {
        watchDisappearance(current);
        return false;
      }
      clearTimer();
      excluded.delete(current.osScreenId);
      if (owned === current) owned = null;
      return true;
    },
    current: () =>
      owned && {
        ownedId: owned.ownedId,
        screenId: owned.screenId,
        osScreenId: owned.osScreenId,
      },
    excludedOsScreenIds: () => [...excluded],
    observeOsScreens(screenIds) {
      if (orphanedOutputName && orphanBaseline) {
        for (const id of screenIds) {
          if (orphanBaseline.has(id)) continue;
          excluded.add(id);
          orphanExcluded.add(id);
        }
      }
      for (const id of excluded)
        if (!screenIds.includes(id) && owned?.osScreenId !== id && !orphanExcluded.has(id))
          excluded.delete(id);
    },
    async close() {
      closed = true;
      clearTimer();
      if (owned) await this.destroy(owned.ownedId);
      if (orphanedOutputName)
        await cleanupUnconfirmedCreate(
          orphanedOutputName,
          null,
          orphanConfirmed,
          orphanBaseline ?? new Set(),
        );
    },
  };
}
