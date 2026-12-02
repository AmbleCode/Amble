import { spawn, type ChildProcessByStdio } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { app } from "electron";
import { createLinuxHyprlandVirtualDisplay } from "./linux-hyprland.js";
import { createLinuxGnomeVirtualDisplay } from "./linux-gnome.js";
import type { StreamCapturePipeline } from "../engine.js";
import {
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  supportsVirtualDisplaySelection,
  STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
  type StreamVirtualDisplayCustomRefreshCapability,
  type StreamVirtualDisplayCustomCapability,
  type StreamVirtualDisplayMode,
  type StreamVirtualDisplaySelection,
} from "@getpaseo/protocol/whole-desktop";

export const VIRTUAL_DISPLAY_MODES = [
  { width: 1280, height: 720, refreshHz: 60 },
  { width: 1920, height: 1080, refreshHz: 60 },
  { width: 2560, height: 1440, refreshHz: 60 },
] as const;

export type VirtualDisplayMode = StreamVirtualDisplayMode;
export type VirtualDisplaySelection = StreamVirtualDisplaySelection;
export type VirtualDisplayUnavailableReason =
  | "unsupported-platform"
  | "capture-permission-required"
  | "helper-missing"
  | "private-api-unavailable"
  | "helper-failed"
  | "capture-unavailable"
  | "screen-not-enumerated";

export interface VirtualDisplayScreen {
  id: string;
}

export type VirtualDisplayLease =
  | { ownedId: string; screenId: string; osScreenId: string; portal?: never }
  | {
      ownedId: string;
      screenId: string;
      portal: { leaseId: string; width: number; height: number };
      osScreenId?: never;
    };

export interface NativeVirtualDisplay {
  /** Portal-only media branch; physical screens continue through Electron. */
  portalPipeline?: StreamCapturePipeline;
  probe(): Promise<
    | {
        supported: true;
        modes: readonly VirtualDisplayMode[];
        automaticMode?: true;
        customMode?: StreamVirtualDisplayCustomCapability;
        customRefreshRate?: StreamVirtualDisplayCustomRefreshCapability;
      }
    | { supported: false; reason: VirtualDisplayUnavailableReason }
  >;
  create(mode: VirtualDisplaySelection): Promise<VirtualDisplayLease>;
  destroy(ownedId: string): Promise<boolean>;
  current(): VirtualDisplayLease | null;
  /** Private OS ids withheld from physical-screen listings during cleanup. */
  excludedOsScreenIds(): readonly string[];
  observeOsScreens(screenIds: readonly string[]): void;
  close(): Promise<void>;
}

type Helper = ChildProcessByStdio<Writable, Readable, null>;

export interface NativeVirtualDisplayOptions {
  /** Reuse the existing exact Electron screen/discovery mapping. */
  listScreens(): Promise<readonly VirtualDisplayScreen[]>;
  onUnavailable?(ownedId: string): void;
  platform?: NodeJS.Platform;
  arch?: NodeJS.Architecture;
  helperPath?: string;
  spawnHelper?: (path: string, args: readonly string[]) => Helper;
  isHelperExecutable?: (path: string) => Promise<boolean>;
  screenCaptureGranted?: () => boolean;
  /** Fail closed until a driver with atomic owner-conditional removal is qualified. */
  windowsDriverQualified?: () => Promise<boolean>;
  /** VDD uses its own pinned-package/protected-helper probe, never the fork's gate. */
  windowsBackend?: "lyre" | "vdd";
  /** Installed portal capture/input qualification is specific to each desktop. */
  linuxPortalQualified?: (desktop: "gnome" | "kde") => boolean;
  /**
   * Fail closed until an installed GNOME host qualifies portal capture. Source
   * tests and a compiled helper are not installation evidence.
   */
  gnomePortalQualified?: () => boolean;
  wait?: (milliseconds: number) => Promise<void>;
}

function packagedHelperPath(platform: NodeJS.Platform, vdd: boolean): string {
  if (platform === "win32" && vdd) {
    return join(
      process.env.ProgramFiles ?? "C:\\Program Files",
      "AmbleCode",
      "VirtualDisplay",
      "amble-vdd.exe",
    );
  }
  const binary = platform === "win32" ? "amble-virtual-display.exe" : "amble-virtual-display";
  return app.isPackaged
    ? join(process.resourcesPath, "native-virtual-display", binary)
    : join(app.getAppPath(), "toolchain", "native-virtual-display", "runtime", binary);
}

function isMode(
  value: VirtualDisplaySelection,
  modes: readonly VirtualDisplayMode[],
): value is VirtualDisplayMode {
  if ("kind" in value) return false;
  return modes.some(
    (mode) =>
      mode.width === value.width &&
      mode.height === value.height &&
      mode.refreshHz === value.refreshHz,
  );
}

function nativeHelperSettings(platform: NodeJS.Platform, options: NativeVirtualDisplayOptions) {
  const vdd = platform === "win32" && options.windowsBackend === "vdd";
  return {
    vdd,
    // The pinned upstream configuration includes 1080p/1440p, but not 720p.
    // Do not rewrite its shared settings to manufacture another mode.
    modes: vdd ? VIRTUAL_DISPLAY_MODES.slice(1) : VIRTUAL_DISPLAY_MODES,
    nativePlatformSupported:
      (platform === "darwin" || platform === "win32") &&
      (!vdd || (options.arch ?? process.arch) === "x64"),
    probeLine: vdd ? "supported-vdd-25.7.23-service-1" : "supported",
    probeTimeoutMs: vdd ? 10_000 : 2_000,
  };
}

/** Reads one bounded status line, never forwarding native stdout to a remote client. */
function firstLine(child: Helper, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    let pending = "";
    let done = false;
    const detach = () => {
      clearTimeout(timer);
      child.stdout.off("data", onData);
      child.off("error", onEnd);
      child.off("exit", onEnd);
    };
    // Single owner of resolve: the first line, error, exit or deadline wins.
    const finish = (value: string | null) => {
      if (done) return;
      done = true;
      detach();
      resolve(value);
    };
    const onEnd = () => finish(null);
    const onData = (chunk: Buffer) => {
      pending += chunk.toString("utf8");
      if (pending.length > 128) return finish(null);
      const newline = pending.indexOf("\n");
      if (newline >= 0) finish(pending.slice(0, newline).trim());
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    timer.unref?.();
    child.stdout.on("data", onData);
    child.once("error", onEnd);
    child.once("exit", onEnd);
  });
}

/** Keep a listener after firstLine returns; child errors may arrive during discovery. */
function watchProcessErrors(child: Helper): () => boolean {
  let failed = false;
  child.on("error", () => {
    failed = true;
  });
  child.stdin.on("error", () => {
    failed = true;
  });
  return () => failed;
}

function stopHelper(child: Helper): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const detach = () => {
      for (const handle of timers) clearTimeout(handle);
      child.off("exit", onExit);
    };
    // Single owner of resolve: the exit, kill failure or hard deadline wins.
    const finish = (exited: boolean) => {
      if (done) return;
      done = true;
      detach();
      resolve(exited);
    };
    const onExit = () => finish(true);
    child.once("exit", onExit);
    const gracefulTimer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        finish(false);
      }
    }, 1_000);
    const killTimer = setTimeout(() => finish(false), 2_000);
    gracefulTimer.unref?.();
    killTimer.unref?.();
    timers.push(gracefulTimer, killTimer);
    try {
      child.stdin.end();
    } catch {
      finish(false);
    }
  });
}

/** Owns at most one native virtual screen. No display-wide removal API is used. */
export function createNativeVirtualDisplay(
  options: NativeVirtualDisplayOptions,
): NativeVirtualDisplay {
  const platform = options.platform ?? process.platform;
  if (platform === "linux") {
    if (process.env.XDG_SESSION_TYPE === "wayland") {
      const tokens = (process.env.XDG_CURRENT_DESKTOP ?? "").toLowerCase().split(":");
      const desktops = (["gnome", "kde"] as const).filter((candidate) =>
        tokens.includes(candidate),
      );
      // Mixed desktop names cannot borrow another compositor's qualification.
      const desktop = desktops.length === 1 ? desktops[0] : undefined;
      const gnomeQualified =
        options.gnomePortalQualified ??
        (() => process.env.LYRE_GNOMME_PORTAL_VIRTUAL_DISPLAY === "1");
      if (
        desktop &&
        (options.linuxPortalQualified?.(desktop) ?? (desktop === "gnome" && gnomeQualified()))
      ) {
        return createLinuxGnomeVirtualDisplay(options);
      }
    }
    return createLinuxHyprlandVirtualDisplay(options);
  }
  const { vdd, modes, nativePlatformSupported, probeLine, probeTimeoutMs } = nativeHelperSettings(
    platform,
    options,
  );
  let customMode: StreamVirtualDisplayCustomCapability | undefined;
  const helperPath = options.helperPath ?? packagedHelperPath(platform, vdd);
  const launch =
    options.spawnHelper ??
    ((path: string, args: readonly string[]) =>
      spawn(path, [...args], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true }) as Helper);
  const wait =
    options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const isHelperExecutable =
    options.isHelperExecutable ??
    (async (path: string) => {
      try {
        await access(path, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
  let owned: {
    ownedId: string;
    screenId: string;
    osScreenId: string;
    child: Helper;
    stopping: boolean;
  } | null = null;
  const excludedOsIds = new Set<string>();
  let creating = false;
  let closed = false;
  let disappearanceTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingCleanup: { child: Helper; osScreenId: string | null } | null = null;
  let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
  interface PendingHelper {
    child: Helper | null;
    retirement: Promise<boolean> | null;
    unconfirmed: boolean;
  }
  let pendingCreate: PendingHelper | null = null;
  const probeChildren = new Set<PendingHelper>();

  const queryCustomSupport = async (refresh = false): Promise<boolean> => {
    let child: Helper;
    try {
      child = launch(helperPath, [refresh ? "--probe-refresh" : "--probe-custom"]);
    } catch {
      return false;
    }
    const pending: PendingHelper = { child, retirement: null, unconfirmed: false };
    probeChildren.add(pending);
    child.once("exit", () => probeChildren.delete(pending));
    const failed = watchProcessErrors(child);
    const result = await firstLine(child, probeTimeoutMs);
    const stopped = await retirePendingHelper(pending);
    if (stopped) probeChildren.delete(pending);
    const replies = vdd
      ? {
          custom: "supported-vdd-25.7.23-service-2-custom-1",
          refresh: "supported-vdd-25.7.23-service-3-refresh-1",
        }
      : { custom: "supported-custom-1", refresh: "supported-custom-refresh-1" };
    return stopped && !closed && !failed() && result === replies[refresh ? "refresh" : "custom"];
  };

  const probeBlocked = (): boolean =>
    Boolean(
      closed ||
      pendingCleanup ||
      excludedOsIds.size ||
      [...probeChildren].some((pending) => pending.unconfirmed),
    );

  const retirePendingHelper = (pending: PendingHelper): Promise<boolean> => {
    if (!pending.child) return Promise.resolve(true);
    pending.retirement ??= stopHelper(pending.child).then((stopped) => {
      pending.unconfirmed = !stopped;
      return stopped;
    });
    return pending.retirement;
  };

  const reconcilePendingCleanup = async () => {
    const pending = pendingCleanup;
    if (!pending || (pending.child.exitCode === null && pending.child.signalCode === null)) return;
    if (pending.osScreenId) {
      // A confirmed helper exit alone is insufficient while its OS display is
      // still enumerated. Keep its tombstone out of physical-screen listings.
      const screens = await options.listScreens().catch(() => null);
      if (pendingCleanup !== pending) return;
      if (!screens || screens.some((screen) => screen.id === pending.osScreenId)) return;
      excludedOsIds.delete(pending.osScreenId);
    }
    if (pendingCleanup === pending) pendingCleanup = null;
  };

  const watchPendingCleanup = () => {
    if (cleanupTimer || !pendingCleanup) return;
    cleanupTimer = setTimeout(async () => {
      cleanupTimer = null;
      await reconcilePendingCleanup();
      if (pendingCleanup) watchPendingCleanup();
    }, 1_000);
    cleanupTimer.unref?.();
  };

  const clearDisappearanceTimer = () => {
    if (disappearanceTimer) clearTimeout(disappearanceTimer);
    disappearanceTimer = null;
  };

  const watchDisappearance = (current: NonNullable<typeof owned>) => {
    if (closed || disappearanceTimer || owned !== current) return;
    disappearanceTimer = setTimeout(async () => {
      disappearanceTimer = null;
      if (closed || owned !== current) return;
      try {
        const screens = await options.listScreens();
        if (closed || owned !== current) return;
        if (!screens.some((screen) => screen.id === current.osScreenId)) {
          excludedOsIds.delete(current.osScreenId);
          owned = null;
          options.onUnavailable?.(current.ownedId);
          return;
        }
      } catch {
        // An enumeration error is not evidence that the OS removed the screen.
      }
      watchDisappearance(current);
    }, 1_000);
    disappearanceTimer.unref?.();
  };

  /** Platform gate for a create. Never asks the OS about a platform we cannot drive. */
  const platformQualified = async (): Promise<boolean> => {
    if (!nativePlatformSupported) return false;
    if (vdd) return (await adapter.probe()).supported;
    if (platform === "win32" && !(await options.windowsDriverQualified?.())) return false;
    return true;
  };

  /** At most one owned screen, no in-flight create, and no unresolved tombstone. */
  const creationSlotFree = (): boolean =>
    !closed &&
    !creating &&
    !owned &&
    !pendingCleanup &&
    ![...probeChildren].some((pending) => pending.unconfirmed) &&
    excludedOsIds.size === 0;

  /**
   * Launches the helper and reads back the OS display it created. The created
   * id is tombstoned immediately so a failure below can never re-advertise it.
   * `adopt` receives the process the moment it is spawned — before any rejection
   * below — so a failed launch still reaches the caller's cleanup path.
   */
  const launchOwnedDisplay = async (mode: VirtualDisplayMode, adopt: (child: Helper) => void) => {
    if (!(await isHelperExecutable(helperPath))) throw new Error("VIRTUAL_DISPLAY_HELPER_MISSING");
    if (closed) throw new Error("VIRTUAL_DISPLAY_UNAVAILABLE");
    const priorScreenIds = new Set((await options.listScreens()).map((screen) => screen.id));
    if (closed) throw new Error("VIRTUAL_DISPLAY_UNAVAILABLE");
    const args = [String(mode.width), String(mode.height)];
    if (mode.refreshHz !== 60) args.push(String(mode.refreshHz));
    const child = launch(helperPath, args);
    adopt(child);
    const helperFailed = watchProcessErrors(child);
    // The preinstalled Windows service owns only this lease. Closing the
    // controller pipe retires its worker without requesting elevation.
    const result = await firstLine(child, vdd ? 60_000 : 5_000);
    const match = /^display:([1-9][0-9]{0,9})$/.exec(result ?? "");
    if (!match) throw new Error("VIRTUAL_DISPLAY_HELPER_FAILED");
    const osScreenId = `desktop-screen-${match[1]}`;
    if (priorScreenIds.has(osScreenId)) throw new Error("VIRTUAL_DISPLAY_SCREEN_NOT_ENUMERATED");
    excludedOsIds.add(osScreenId);
    return { child, osScreenId, helperFailed };
  };

  /**
   * Polls until the new display is enumerated. CoreGraphics creation precedes
   * Electron's display-change event, so accept only the exact mapped source —
   * never the first screen or a title match. A concurrent close stops the wait.
   */
  const awaitEnumeration = async (
    child: Helper,
    osScreenId: string,
    helperFailed: () => boolean,
  ): Promise<boolean> => {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      if (closed) return false;
      if (helperFailed() || child.exitCode !== null || child.signalCode !== null)
        throw new Error("VIRTUAL_DISPLAY_HELPER_EXITED");
      const screens = await options.listScreens();
      if (closed) return false;
      if (screens.some((screen) => screen.id === osScreenId)) return true;
      await wait(200);
    }
    return false;
  };

  /** Publishes the lease and retires it if the helper dies on its own. */
  const claimOwnership = (
    child: Helper,
    osScreenId: string,
  ): { ownedId: string; screenId: string; osScreenId: string } => {
    const ownedId = randomUUID();
    // CGDirectDisplayID can be reused after removal. A generation-bound
    // public id prevents a delayed old Remove from targeting a new screen.
    const screenId = `virtual-screen-${ownedId}`;
    const currentChild = child;
    owned = { ownedId, screenId, osScreenId, child: currentChild, stopping: false };
    const onEnd = () => {
      if (owned?.child !== currentChild) return;
      if (owned.stopping) return;
      owned = null;
      options.onUnavailable?.(ownedId);
    };
    currentChild.once("exit", onEnd);
    currentChild.once("error", onEnd);
    return { ownedId, screenId, osScreenId };
  };

  /** Waits out a failed create's helper exit and OS screen tombstone. */
  const drainFailedCreate = async (): Promise<void> => {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await reconcilePendingCleanup();
      if (!pendingCleanup) break;
      await wait(200);
    }
    await reconcilePendingCleanup();
    watchPendingCleanup();
  };

  const probePrerequisites = async (): Promise<VirtualDisplayUnavailableReason | null> => {
    if (probeBlocked()) return "helper-failed";
    if (!nativePlatformSupported) return "unsupported-platform";
    if (platform === "win32" && !vdd && !(await options.windowsDriverQualified?.()))
      return "helper-failed";
    if (closed) return "helper-failed";
    if (platform === "darwin" && options.screenCaptureGranted && !options.screenCaptureGranted())
      return "capture-permission-required";
    const executable = await isHelperExecutable(helperPath);
    if (closed) return "helper-failed";
    return executable ? null : "helper-missing";
  };

  const approveCreationMode = async (
    mode: VirtualDisplaySelection,
  ): Promise<VirtualDisplayMode | null> => {
    if (!("kind" in mode)) return isMode(mode, modes) ? mode : null;
    if (mode.kind !== "custom") return null;
    const capability = await adapter.probe();
    return capability.supported &&
      supportsVirtualDisplaySelection(
        {
          modes: [...modes],
          customMode: capability.customMode,
          customRefreshRate: capability.customRefreshRate,
        },
        mode,
      )
      ? mode
      : null;
  };

  const adapter: NativeVirtualDisplay = {
    async probe() {
      const reason = await probePrerequisites();
      if (reason) return { supported: false, reason };
      let child: Helper;
      try {
        child = launch(helperPath, ["--probe"]);
      } catch {
        return { supported: false, reason: "helper-failed" };
      }
      const pending: PendingHelper = { child, retirement: null, unconfirmed: false };
      probeChildren.add(pending);
      child.once("exit", () => probeChildren.delete(pending));
      const helperFailed = watchProcessErrors(child);
      const result = await firstLine(child, probeTimeoutMs);
      if (!(await retirePendingHelper(pending)))
        return { supported: false, reason: "helper-failed" };
      probeChildren.delete(pending);
      if (closed) return { supported: false, reason: "helper-failed" };
      const fixedReady = result === probeLine && !helperFailed();
      customMode =
        fixedReady && (await queryCustomSupport())
          ? STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS
          : undefined;
      const customRefreshRate =
        customMode && (await queryCustomSupport(true))
          ? STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS
          : undefined;
      if (closed || probeBlocked()) return { supported: false, reason: "helper-failed" };
      return fixedReady
        ? {
            supported: true,
            modes,
            ...(customMode ? { customMode } : {}),
            ...(customRefreshRate ? { customRefreshRate } : {}),
          }
        : {
            supported: false,
            reason: platform === "win32" ? "helper-failed" : "private-api-unavailable",
          };
    },

    async create(mode) {
      if (!(await platformQualified())) throw new Error("VIRTUAL_DISPLAY_UNAVAILABLE");
      const approved = await approveCreationMode(mode);
      if (!approved) throw new Error("VIRTUAL_DISPLAY_UNAVAILABLE");
      if (!creationSlotFree()) throw new Error("VIRTUAL_DISPLAY_UNAVAILABLE");
      // Recording permission is only asked for once a create would otherwise proceed.
      if (platform === "darwin" && options.screenCaptureGranted && !options.screenCaptureGranted())
        throw new Error("VIRTUAL_DISPLAY_UNAVAILABLE");
      creating = true;
      const pending: PendingHelper = { child: null, retirement: null, unconfirmed: false };
      pendingCreate = pending;
      let child: Helper | null = null;
      let createdOsScreenId: string | null = null;
      try {
        const started = await launchOwnedDisplay(approved, (spawned) => {
          child = spawned;
          pending.child = spawned;
        });
        child = started.child;
        createdOsScreenId = started.osScreenId;
        if (!(await awaitEnumeration(started.child, started.osScreenId, started.helperFailed)))
          throw new Error(
            closed ? "VIRTUAL_DISPLAY_UNAVAILABLE" : "VIRTUAL_DISPLAY_SCREEN_NOT_ENUMERATED",
          );
        if (closed || pendingCreate !== pending) throw new Error("VIRTUAL_DISPLAY_UNAVAILABLE");
        if (
          started.helperFailed() ||
          started.child.exitCode !== null ||
          started.child.signalCode !== null
        )
          throw new Error("VIRTUAL_DISPLAY_HELPER_EXITED");
        return claimOwnership(started.child, started.osScreenId);
      } catch (error) {
        if (child) {
          const cleanup = { child, osScreenId: createdOsScreenId };
          pendingCleanup = cleanup;
          child.once("exit", () => {
            void reconcilePendingCleanup();
          });
          await retirePendingHelper(pending);
        }
        await drainFailedCreate();
        throw error;
      } finally {
        if (pendingCreate === pending) pendingCreate = null;
        creating = false;
      }
    },

    async destroy(ownedId) {
      if (!owned || owned.ownedId !== ownedId) return false;
      const current = owned;
      current.stopping = true;
      if (!(await stopHelper(current.child))) {
        current.stopping = false;
        return false;
      }
      for (let attempt = 0; attempt < 15; attempt += 1) {
        const visible = (await options.listScreens().catch(() => null))?.some(
          (screen) => screen.id === current.osScreenId,
        );
        if (visible === false) {
          if (owned === current) {
            clearDisappearanceTimer();
            excludedOsIds.delete(current.osScreenId);
            owned = null;
          }
          return true;
        }
        await wait(200);
      }
      // Keep the generation-owned tombstone and exclude its OS id from physical
      // listings. A later Remove can confirm disappearance without a child.
      watchDisappearance(current);
      return false;
    },

    current() {
      return owned
        ? { ownedId: owned.ownedId, screenId: owned.screenId, osScreenId: owned.osScreenId }
        : null;
    },

    excludedOsScreenIds() {
      return [...excludedOsIds];
    },

    observeOsScreens(screenIds) {
      for (const id of excludedOsIds) {
        if (
          !screenIds.includes(id) &&
          owned?.osScreenId !== id &&
          pendingCleanup?.osScreenId !== id
        )
          excludedOsIds.delete(id);
      }
    },

    async close() {
      closed = true;
      clearDisappearanceTimer();
      const creatingOwner = pendingCreate;
      await Promise.all([
        ...(creatingOwner?.child ? [retirePendingHelper(creatingOwner)] : []),
        ...[...probeChildren].map(retirePendingHelper),
      ]);
      if (pendingCleanup) {
        if (creatingOwner && pendingCleanup.child === creatingOwner.child)
          await retirePendingHelper(creatingOwner);
        else await stopHelper(pendingCleanup.child);
        await reconcilePendingCleanup();
        watchPendingCleanup();
      }
      if (!owned) return;
      const current = owned;
      await this.destroy(current.ownedId);
    },
  };
  return adapter;
}
