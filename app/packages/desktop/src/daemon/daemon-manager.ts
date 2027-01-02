// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  createOutputMuteCommandHandlers,
  type OutputMuteController,
} from "../features/output-mute/index.js";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { assertHostOperation } from "@getpaseo/server/host-distribution";
import path from "node:path";
import { app, ipcMain, powerMonitor } from "electron";
import { desktopHostDistribution } from "../features/host-presence/mac-app-store/index.js";
import { DesktopCrossHostAgentBridge } from "../features/cross-host/cross-host-agent-bridge/index.js";
import { requestLocalOwner } from "./local-owner-http.js";
import log from "electron-log/main";
import {
  resolvePaseoHome,
  readDaemonInstance,
  isSameDaemonInstance,
  type DaemonInstance,
} from "@getpaseo/server/daemon-files";
import {
  createDesktopAttachmentManager,
  type DesktopAttachmentManager,
} from "../features/attachments.js";
import { startHostUpdateBridge, type HostUpdateBridge } from "../features/host-update-bridge.js";
import type { stopDaemonInstance } from "@getpaseo/server/daemon-control";
import type { AppUpdateCheckIntent, AppReleaseChannel } from "../features/app-update-types.js";

function loadDaemonControl() {
  return import("@getpaseo/server/daemon-control");
}

function loadAutoUpdater() {
  return import("../features/auto-updater.js");
}
import {
  getBundledCliShimPath,
  getCliInstallStatus,
  installCli,
  uninstallCli,
} from "../integrations/cli-install/index.js";
import { windowTransport } from "./local-transport.js";
import {
  createNodeEntrypointInvocation,
  resolveDaemonRunnerEntrypoint,
  resolvePackagedBaguetteDir,
  resolvePackagedServeSimDir,
  resolvePackagedFastlaneToolchainDir,
} from "./runtime-paths.js";
import { accountAccessLaunchEnvironment } from "./account-access-config.js";
import {
  ExternalCliCommandError,
  runExternalCliJsonCommand,
  runExternalCliTextCommand,
} from "./cli/external.js";
import { readLocalDaemonStatus } from "./local-status.js";
import {
  createDesktopSettingsCommandHandlers,
  type DesktopCommandHandler,
} from "../settings/desktop-settings-commands.js";
import type { DesktopSettings } from "../settings/desktop-settings.js";
import { getDesktopSettingsStore } from "../settings/desktop-settings-electron.js";
import { createRealProfileCommandHandlers } from "../features/browser-access/real-browser-profile/index.js";
import { createScreenAskCommandHandlers } from "../features/screen-ask/commands.js";
import { createOpenOnStartupCommandHandlers } from "../features/navigation/open-on-startup/index.js";
import { isRunningUnderARM64Translation } from "../system/arm64-translation.js";
import { readSandboxStatus } from "../diagnostics/sandbox.js";
import { getMacDesktopPermissions, openMacPermissionPane } from "../diagnostics/mac-permissions.js";
import { getDesktopAppLogs } from "../diagnostics/app-logs.js";
import { getDesktopUpdaterDiagnostics } from "../diagnostics/updater.js";
import {
  deleteLegacySkillSelection,
  readLegacySkillSelection,
} from "../integrations/legacy-skill-selection.js";
import { tailFile } from "../diagnostics/tail-file.js";
import { getHostLockState } from "../features/host-presence/lock-state/index.js";
import { createDaemonRecoveryWatchdog, type DaemonRecoveryWatchdog } from "./recovery-watchdog.js";
import { repairStartupFiles, type StartupFileRepairResult } from "./startup-file-repair.js";
import {
  stopManagerDaemonIfIdle,
  requestManagerLifecycleStop,
  type ManagerBackgroundDisposition,
} from "../features/manager-suite/manager-background-lifecycle/index.js";

const DAEMON_LOG_FILENAME = "daemon.log";
let ownedLaunch: { home: string; instance: DaemonInstance; lockPath: string } | null = null;
let recoveryWatchdog: DaemonRecoveryWatchdog | null = null;
let daemonManagementQuitting = false;
let nextRecoveryAttemptAt = 0;
let recoveryFailures = 0;

type DesktopDaemonState = "starting" | "running" | "stopped" | "errored";
const DESKTOP_DAEMON_STOP_REASON_VALUES = [
  "manual_ipc",
  "settings",
  "host_remove",
  "quit",
  "app_update",
  "version_mismatch",
  "restart",
] as const;
export type DesktopDaemonStopReason = (typeof DESKTOP_DAEMON_STOP_REASON_VALUES)[number];

const DESKTOP_DAEMON_STOP_REASONS = new Set<string>(DESKTOP_DAEMON_STOP_REASON_VALUES);
const DEFAULT_DESKTOP_DAEMON_STOP_REASON: DesktopDaemonStopReason = "manual_ipc";

export interface DesktopDaemonStatus {
  serverId: string;
  status: DesktopDaemonState;
  listen: string | null;
  ownerEndpoint?: string;
  hostname: string | null;
  pid: number | null;
  home: string;
  version: string | null;
  desktopManaged: boolean;
  ownedByDesktop: boolean;
  startedAt: string | null;
  error: string | null;
}

interface DesktopDaemonLogs {
  logPath: string;
  contents: string;
}

function parseReleaseChannel(
  args: Record<string, unknown> | undefined,
): AppReleaseChannel | undefined {
  if (args?.releaseChannel === "beta") {
    return "beta";
  }
  if (args?.releaseChannel === "stable") {
    return "stable";
  }
  return undefined;
}

function parseAppUpdateCheckIntent(
  args: Record<string, unknown> | undefined,
): AppUpdateCheckIntent {
  return args?.intent === "manual" ? "manual" : "automatic";
}

function parseDesktopDaemonStopReason(
  args: Record<string, unknown> | undefined,
): DesktopDaemonStopReason {
  const reason = args?.reason;
  if (typeof reason === "string" && DESKTOP_DAEMON_STOP_REASONS.has(reason)) {
    return reason as DesktopDaemonStopReason;
  }
  return DEFAULT_DESKTOP_DAEMON_STOP_REASON;
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function getAmbleHome(): string {
  return resolvePaseoHome(process.env);
}

function logFilePath(): string {
  return path.join(getAmbleHome(), DAEMON_LOG_FILENAME);
}

export function isDesktopManagedDaemonRunningSync(): boolean {
  if (!ownedLaunch) return false;
  try {
    const lock = JSON.parse(readFileSync(ownedLaunch.lockPath, "utf8"));
    return isSameDaemonInstance(lock, ownedLaunch.instance) && isProcessRunning(lock.pid);
  } catch {
    return false;
  }
}

export async function stopDesktopDaemonViaCli(
  reason: DesktopDaemonStopReason = DEFAULT_DESKTOP_DAEMON_STOP_REASON,
): Promise<void> {
  await stopDesktopDaemon(reason);
}

export async function stopDaemonRecoveryForQuit(): Promise<void> {
  daemonManagementQuitting = true;
  const watchdog = recoveryWatchdog;
  recoveryWatchdog = null;
  await watchdog?.stop();
}

export function resumeDaemonRecoveryAfterCancelledQuit(): void {
  daemonManagementQuitting = false;
  watchOwnedDaemon();
}

function watchOwnedDaemon(): void {
  if (daemonManagementQuitting || recoveryWatchdog || !ownedLaunch) return;
  recoveryWatchdog = createDaemonRecoveryWatchdog({
    checkAndRecover: async () => {
      const captured = ownedLaunch;
      if (!captured || daemonManagementQuitting) return;
      const current = await readDaemonInstance(captured.home);
      if (daemonManagementQuitting || ownedLaunch !== captured) return;
      if (current) {
        // A different supervisor may have taken over this home. Never stop or
        // replace a process that this desktop instance did not launch.
        if (!isSameDaemonInstance(current, captured.instance)) {
          abandonOwnedDaemonWatchdog();
        }
        return;
      }
      if (Date.now() < nextRecoveryAttemptAt) return;
      if (!(await getDesktopSettingsStore().get()).daemon.manageBuiltInDaemon) return;
      if (daemonManagementQuitting || ownedLaunch !== captured) return;
      logDesktopDaemonLifecycle("managed supervisor disappeared; restarting", {
        previousPid: captured.instance.pid,
      });
      try {
        const status = await startDaemon(true);
        if (status.status === "running" || status.status === "starting") {
          if (!status.ownedByDesktop) {
            if (ownedLaunch === captured) abandonOwnedDaemonWatchdog();
            return;
          }
        }
        if (status.status !== "running" && status.status !== "starting") {
          throw new Error(`Recovered daemon reported ${status.status}`);
        }
        recoveryFailures = 0;
        nextRecoveryAttemptAt = 0;
        logDesktopDaemonLifecycle("managed supervisor recovered", { pid: status.pid });
      } catch (error) {
        recoveryFailures += 1;
        nextRecoveryAttemptAt = Date.now() + Math.min(60_000, 5_000 * 2 ** recoveryFailures);
        throw error;
      }
    },
    onError: (error) => log.error("[desktop daemon] recovery failed", error),
  });
  recoveryWatchdog.start();
}

function abandonOwnedDaemonWatchdog(): void {
  ownedLaunch = null;
  // Ownership is desktop state, not lock state: a foreign supervisor can take a
  // home over without moving the lock, so the memo cannot notice it.
  invalidateDesktopStatusMemos();
  // A foreign supervisor owns this home now. Release the monitor slot so a
  // later desktop-owned launch can install a fresh monitor.
  const watchdog = recoveryWatchdog;
  recoveryWatchdog = null;
  void watchdog?.stop();
}

function isProcessRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === "EPERM") {
      return true;
    }
    return false;
  }
}

function logDesktopDaemonLifecycle(message: string, details?: Record<string, unknown>): void {
  log.info("[desktop daemon]", message, {
    pid: process.pid,
    ...details,
  });
}

function statusFromDaemonProbe(
  payload: Record<string, unknown>,
  home: string,
): DesktopDaemonStatus {
  const local = typeof payload.localDaemon === "string" ? payload.localDaemon : "stopped";
  const processAlive = local === "running" || local === "not_ready";
  let status: DesktopDaemonState = "stopped";
  if (local === "not_ready") status = "starting";
  if (local === "running") status = "running";
  return {
    serverId: typeof payload.serverId === "string" ? payload.serverId : "",
    status,
    listen: typeof payload.listen === "string" ? payload.listen : null,
    ownerEndpoint: typeof payload.ownerEndpoint === "string" ? payload.ownerEndpoint : undefined,
    hostname:
      status === "running" && typeof payload.hostname === "string" ? payload.hostname : null,
    pid: processAlive && typeof payload.pid === "number" ? payload.pid : null,
    home,
    version: typeof payload.daemonVersion === "string" ? payload.daemonVersion : null,
    desktopManaged: payload.desktopManaged === true,
    startedAt: typeof payload.startedAt === "string" ? payload.startedAt : null,
    ownedByDesktop: Boolean(
      ownedLaunch &&
      ownedLaunch.home === home &&
      payload.pid === ownedLaunch.instance.pid &&
      payload.startedAt === ownedLaunch.instance.startedAt,
    ),
    error: null,
  };
}

// The single source of the installed app version: it is what the daemon reports
// (LYRE_APP_VERSION) and what the renderer reads through the launch argument, so
// the app, its daemon and a paired client never disagree about the release.
export function resolveDesktopAppVersion(): string {
  if (app.isPackaged) {
    return app.getVersion();
  }

  try {
    const packageJsonPath = path.join(__dirname, "..", "..", "package.json");
    const pkg = JSON.parse(readFileSync(packageJsonPath, "utf-8")) as {
      version?: unknown;
    };
    if (typeof pkg.version === "string" && pkg.version.trim().length > 0) {
      return pkg.version.trim();
    }
  } catch {
    // Fall back to Electron's default version if the package metadata is unavailable.
  }

  return app.getVersion();
}

// ---------------------------------------------------------------------------
// Daemon lifecycle
// ---------------------------------------------------------------------------

/**
 * A resolved status is reusable only while the daemon lock that produced it is
 * unchanged. `statusFromDaemonProbe` reads every lifecycle field from that lock
 * (status, listen, pid, serverId, startedAt, hostname, desktopManaged), so an
 * identical lock identity means a fresh probe would report the same thing: a
 * start, stop, crash, supervisor replacement and port or identity change all move
 * the identity, and each of them drops the memo on the next request.
 *
 * The TTL therefore does not carry the lifecycle guarantee. It bounds how long a
 * value only the live connection contributes (the daemon version) goes
 * unrefreshed, and it stays above the 5 s recovery-watchdog poll that actually
 * recovers a daemon which died without releasing its lock. A failed probe is
 * never memoized, so an unavailable status endpoint is checked again per request.
 */
const DAEMON_STATUS_MEMO_TTL_MS = 15_000;

/** The daemon lock fields a probe result was derived from, read without the CLI. */
interface DaemonLockIdentity {
  pid: number;
  startedAt: string;
  listen: string | null;
  serverId: string | null;
  hostname: string;
  desktopManaged: boolean;
}

interface DaemonStatusMemo {
  identity: DaemonLockIdentity | null;
  status: DesktopDaemonStatus;
  expiresAt: number;
}

type LockObservation = { kind: "known"; identity: DaemonLockIdentity | null } | { kind: "unknown" };

const pendingStatusProbes = new Map<string, Promise<DesktopDaemonStatus>>();
const daemonStatusMemos = new Map<string, DaemonStatusMemo>();

export function resolveDesktopDaemonStatus(): Promise<DesktopDaemonStatus> {
  const home = getAmbleHome();
  const pending = pendingStatusProbes.get(home);
  if (pending) return pending;

  // Startup, settings and renderer consumers can request status concurrently.
  // Share pending work, and reuse a completed probe whose daemon lock is
  // unchanged: a completed status must never mask a lifecycle change, and the
  // lock identity is what proves it has not.
  const probe = resolveUnsharedDesktopDaemonStatus(home).finally(() => {
    pendingStatusProbes.delete(home);
  });
  pendingStatusProbes.set(home, probe);
  return probe;
}

/**
 * Discards every memoized status. Called on the lifecycle transitions this
 * process performs, so a status resolved after a start or a stop can never be
 * answered from a probe taken before it.
 */
function invalidateDesktopStatusMemos(): void {
  daemonStatusMemos.clear();
}

async function resolveUnsharedDesktopDaemonStatus(home: string): Promise<DesktopDaemonStatus> {
  const observed = await observeDaemonLockIdentity(home);
  const memo = daemonStatusMemos.get(home);
  if (
    observed.kind === "known" &&
    memo &&
    Date.now() < memo.expiresAt &&
    sameLockIdentity(observed.identity, memo.identity)
  ) {
    return memo.status;
  }
  // The identity is read before the probe, so a daemon that changes while the
  // probe runs leaves a memo whose identity no longer matches: the next request
  // probes again rather than trusting a status that may already be stale.
  // A known missing owner is sufficient for an idle status poll. An unreadable
  // lock still needs a fresh observation and must never produce a cached result.
  const status =
    observed.kind === "known" && observed.identity === null
      ? statusFromDaemonProbe({ localDaemon: "stopped" }, home)
      : await probeDesktopDaemonStatus(home);
  if (observed.kind === "known" && status.status !== "errored") {
    daemonStatusMemos.set(home, {
      identity: observed.identity,
      status,
      expiresAt: Date.now() + DAEMON_STATUS_MEMO_TTL_MS,
    });
  } else {
    daemonStatusMemos.delete(home);
  }
  return status;
}

async function observeDaemonLockIdentity(home: string): Promise<LockObservation> {
  try {
    const instance = await readDaemonInstance(home);
    return { kind: "known", identity: instance ? lockIdentityOf(instance) : null };
  } catch {
    // An unreadable lock is not evidence that the daemon is unchanged.
    return { kind: "unknown" };
  }
}

function lockIdentityOf(instance: DaemonInstance): DaemonLockIdentity {
  return {
    pid: instance.pid,
    startedAt: instance.startedAt,
    listen: instance.listen,
    serverId: instance.serverId ?? null,
    hostname: instance.hostname,
    desktopManaged: instance.desktopManaged === true,
  };
}

function sameLockIdentity(
  left: DaemonLockIdentity | null,
  right: DaemonLockIdentity | null,
): boolean {
  if (!left || !right) return left === right;
  return (
    left.pid === right.pid &&
    left.startedAt === right.startedAt &&
    left.listen === right.listen &&
    left.serverId === right.serverId &&
    left.hostname === right.hostname &&
    left.desktopManaged === right.desktopManaged
  );
}

async function probeDesktopDaemonStatus(home: string): Promise<DesktopDaemonStatus> {
  try {
    const payload = await readLocalDaemonStatus(home);
    return statusFromDaemonProbe(payload, home);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logDesktopDaemonLifecycle("resolveStatus failed", { error: errorMessage });
    return {
      serverId: "",
      status: "errored",
      listen: null,
      hostname: null,
      pid: null,
      home,
      version: null,
      desktopManaged: false,
      ownedByDesktop: false,
      startedAt: null,
      error: errorMessage,
    };
  }
}

function normalizeVersion(version: string | null): string | null {
  const trimmed = version?.trim();
  if (!trimmed) return null;
  return trimmed.replace(/^v/i, "");
}

function shouldRestartForVersion(current: DesktopDaemonStatus): boolean {
  // A version-mismatched daemon should be restarted when it was launched by any
  // desktop app (desktopManaged) — not just this exact process.  The installed
  // app and the bundled daemon are always shipped together, so a foreign managed
  // daemon with a different version can never serve the current client correctly.
  if (!current.desktopManaged) return false;
  const appVersion = normalizeVersion(resolveDesktopAppVersion());
  const daemonVersion = normalizeVersion(current.version);
  return Boolean(appVersion && daemonVersion && appVersion !== daemonVersion);
}

function assertBuiltInDaemonManagementEnabled(settings: DesktopSettings): void {
  if (!settings.daemon.manageBuiltInDaemon) {
    throw new Error("Built-in daemon management is disabled.");
  }
}

const pendingDaemonStarts = new Map<string, Promise<DesktopDaemonStatus>>();

function assertDaemonStatusAvailable(status: DesktopDaemonStatus): void {
  if (status.status === "errored") {
    throw new Error(status.error ?? "DAEMON_START_FAILED: Desktop host status is unavailable.");
  }
}

function startDaemon(recovering = false): Promise<DesktopDaemonStatus> {
  if (recovering) return startUnsharedDaemon(true);
  const home = getAmbleHome();
  const pending = pendingDaemonStarts.get(home);
  if (pending) return pending;
  const launch = startUnsharedDaemon(false).finally(() => pendingDaemonStarts.delete(home));
  pendingDaemonStarts.set(home, launch);
  return launch;
}

async function startUnsharedDaemon(recovering: boolean): Promise<DesktopDaemonStatus> {
  if (daemonManagementQuitting) throw new Error("Desktop app is quitting.");
  assertBuiltInDaemonManagementEnabled(await getDesktopSettingsStore().get());

  // The pre-flight read decides whether a version-mismatched daemon is replaced,
  // so it must observe the daemon now, not a status taken before this launch.
  invalidateDesktopStatusMemos();
  // Starting or recovering is a mutation: probe again even if an idle poll has
  // already observed no owner. A foreign supervisor may have appeared since it.
  const current = await probeDesktopDaemonStatus(getAmbleHome());
  logDesktopDaemonLifecycle("initial status check before start", {
    status: current.status,
    pid: current.pid,
    listen: current.listen,
    serverId: current.serverId || null,
    error: current.error,
    desktopManaged: current.desktopManaged,
  });
  assertDaemonStatusAvailable(current);
  if (current.status === "running" || current.status === "starting") {
    // Automatic recovery cannot take over another desktop instance's daemon.
    // Explicit startup retains the existing version-mismatch replacement path.
    if (recovering && !current.ownedByDesktop) return current;
    if (shouldRestartForVersion(current)) {
      logDesktopDaemonLifecycle("daemon version mismatch, restarting", {
        appVersion: normalizeVersion(resolveDesktopAppVersion()),
        daemonVersion: normalizeVersion(current.version),
      });
      const disposition = await stopDesktopDaemonConditionally("version_mismatch", recovering);
      if (disposition.kind !== "stopped") return resolveDesktopDaemonStatus();
    } else {
      if (current.ownedByDesktop) watchOwnedDaemon();
      return current;
    }
  }

  const {
    startDaemonInstance,
    DaemonInstanceError,
    resolveDaemonInstancePath,
    migrateDefaultHome,
  } = await loadDaemonControl();
  // Before the home is chosen: the daemon is handed it explicitly and cannot move it itself.
  await migrateDefaultHome({ log: (message) => log.info(message) });
  const home = getAmbleHome();
  const fastlaneToolchainDir = resolvePackagedFastlaneToolchainDir();
  const baguetteDir = resolvePackagedBaguetteDir();
  const serveSimDir = resolvePackagedServeSimDir();
  const invocation = createNodeEntrypointInvocation({
    entrypoint: resolveDaemonRunnerEntrypoint(),
    argvMode: "node-script",
    args: [],
    baseEnv: process.env,
  });
  let readinessFailure: Error | undefined;
  hostUpdateBridge = await replaceHostUpdateBridge(hostUpdateBridge);
  try {
    await startDaemonInstance({
      home,
      // A first launch can take over 30 seconds to publish its lock; without one this wait
      // ends in an error although the process is alive.
      timeoutMs: 120_000,
      ...invocation,
      env: {
        ...invocation.env,
        ...accountAccessLaunchEnvironment({
          packaged: app.isPackaged,
          configFile: path.resolve(__dirname, "../marketplace-public.json"),
          env: process.env,
        }),
        // COMPAT(ambleEnvNames): set both CLI names until the PASEO_ fallback is removed.
        LYRE_CLI: getBundledCliShimPath(),
        PASEO_CLI: getBundledCliShimPath(),
        LYRE_APP_VERSION: resolveDesktopAppVersion(),
        // The daemon refuses computer control of this window and its approval cards. The pid and
        // executable are what identify them; the product process name alone is not enough in a
        // development build whose executable is a generic runtime.
        ...hostUpdateBridge?.environment,
        AMBLE_DESKTOP_PID: String(process.pid),
        AMBLE_DESKTOP_EXE: process.execPath,
        ...(fastlaneToolchainDir ? { LYRE_TOOLCHAIN_DIR: fastlaneToolchainDir } : {}),
        ...(baguetteDir ? { LYRE_BAGUETTE_DIR: baguetteDir } : {}),
        ...(serveSimDir ? { LYRE_SERVE_SIM_DIR: serveSimDir } : {}),
      },
      mode: "managed",
      desktopManaged: true,
      onAcquired: (instance) => {
        ownedLaunch = { home, instance, lockPath: resolveDaemonInstancePath(home) };
        invalidateDesktopStatusMemos();
      },
    });
  } catch (error) {
    if (!(error instanceof DaemonInstanceError && error.code === "DAEMON_NOT_READY")) throw error;
    readinessFailure = error;
  }
  const status = await resolveDesktopDaemonStatus();
  if (readinessFailure && status.status === "stopped") throw readinessFailure;
  if (status.ownedByDesktop) watchOwnedDaemon();
  return status;
}

function assertConfirmedDaemonStop(
  reason: DesktopDaemonStopReason,
  instance: DaemonInstance | null,
  confirmedInstance?: { pid: number; startedAt: string },
): void {
  if (
    confirmedInstance &&
    (reason !== "manual_ipc" ||
      !instance ||
      instance.pid !== confirmedInstance.pid ||
      instance.startedAt !== confirmedInstance.startedAt)
  ) {
    throw new Error(
      "Daemon changed since confirmation; inspect its current home and PID before stopping it.",
    );
  }
}

async function readDaemonAfterRecovery(home: string): Promise<DaemonInstance | null> {
  // Drain a recovery already in progress before treating a missing daemon as
  // stopped. It may have acquired a replacement lock while we waited.
  const watchdog = recoveryWatchdog;
  recoveryWatchdog = null;
  await watchdog?.stop();
  const instance = await readDaemonInstance(home);
  if (!instance) ownedLaunch = null;
  return instance;
}

/** An app update or a version mismatch replaces the daemon with the one this Desktop bundles. */
function isReplacement(reason: DesktopDaemonStopReason): boolean {
  return reason === "app_update" || reason === "version_mismatch";
}

/**
 * While Desktop manages the built-in daemon, a replacement applies to every daemon Desktop
 * launched, which `paseo.pid` records as `desktopManaged`. That includes one an earlier Desktop
 * session left running. Other automatic stops apply only to a daemon this session launched.
 */
async function replacesDesktopDaemon(
  reason: DesktopDaemonStopReason,
  instance: DaemonInstance | null,
): Promise<boolean> {
  if (!isReplacement(reason) || instance?.desktopManaged !== true) return false;
  return (await getDesktopSettingsStore().get()).daemon.manageBuiltInDaemon;
}

async function stopAuthority(
  instance: DaemonInstance,
  home: string,
  reason: DesktopDaemonStopReason,
  confirmedInstance?: { pid: number; startedAt: string },
): Promise<{ owned: boolean; allowed: boolean }> {
  const owned = Boolean(
    ownedLaunch &&
    ownedLaunch.home === home &&
    isSameDaemonInstance(instance, ownedLaunch.instance),
  );
  const explicit =
    reason === "manual_ipc" &&
    confirmedInstance?.pid === instance.pid &&
    confirmedInstance.startedAt === instance.startedAt;
  // The installed app and bundled daemon ship together, so a replacement may stop a managed
  // daemon an earlier session launched, but only while Desktop manages the built-in daemon.
  const replacement = await replacesDesktopDaemon(reason, instance);
  return { owned, allowed: owned || explicit || replacement };
}

export async function stopDesktopDaemon(
  reason: DesktopDaemonStopReason = DEFAULT_DESKTOP_DAEMON_STOP_REASON,
  confirmedInstance?: { pid: number; startedAt: string },
  recovering = false,
): Promise<DesktopDaemonStatus> {
  if (reason === "quit" || reason === "version_mismatch") {
    await stopDesktopDaemonConditionally(reason, recovering);
    return resolveDesktopDaemonStatus();
  }
  const home = getAmbleHome();
  let instance = await readDaemonInstance(home);
  assertConfirmedDaemonStop(reason, instance, confirmedInstance);
  if (!instance && ownedLaunch && !recovering) instance = await readDaemonAfterRecovery(home);
  if (!instance) return resolveDesktopDaemonStatus();
  const { owned, allowed } = await stopAuthority(instance, home, reason, confirmedInstance);
  if (!allowed) return resolveDesktopDaemonStatus();
  // A recovery check must not await its own watchdog. All other stop paths
  // drain an active check only after confirming that a stop will occur.
  const watchdog = recovering ? null : recoveryWatchdog;
  if (watchdog) {
    recoveryWatchdog = null;
    await watchdog.stop();
  }
  const keepTerminals = keepsTerminalsOnStop(reason, process.platform);
  logDesktopDaemonLifecycle("stopping captured supervisor", {
    reason,
    pid: instance.pid,
    owned,
    keepTerminals,
  });
  try {
    await stopCapturedDaemon({ home, instance, reason, keepTerminals });
  } catch (error) {
    if (owned && !daemonManagementQuitting) watchOwnedDaemon();
    throw error;
  }
  if (owned) ownedLaunch = null;
  // A confirmed stop must be reported even when the released lock has not moved
  // yet, and even when a foreign supervisor keeps an identical lock.
  invalidateDesktopStatusMemos();
  return resolveDesktopDaemonStatus();
}

/** Conditional client closure uses native host admission and a wait-only process seam. */
function assertStoreQuitLock(instance: DaemonInstance | null): void {
  if (
    ownedLaunch &&
    isProcessRunning(ownedLaunch.instance.pid) &&
    (!instance || !isSameDaemonInstance(instance, ownedLaunch.instance))
  )
    throw new Error("MAC_APP_STORE_QUIT_STOP_UNCONFIRMED");
}

async function stopStoreDaemon(
  home: string,
  captured: DaemonInstance,
  owned: boolean,
  onShutdownRequested?: () => void,
): Promise<{ kind: "stopped" }> {
  onShutdownRequested?.();
  const { stopDaemonInstance } = await loadDaemonControl();
  await stopDaemonInstance(home, {
    instance: captured,
    timeoutMs: 15_000,
    requestShutdown: async (ready) => {
      await runExternalCliJsonCommand(["daemon", "stop", "--host", ready.listen, "--json"]);
    },
  });
  if (owned && ownedLaunch && isSameDaemonInstance(ownedLaunch.instance, captured))
    ownedLaunch = null;
  invalidateDesktopStatusMemos();
  return { kind: "stopped" };
}

async function readDaemonForConditionalStop(
  home: string,
  recovering: boolean,
  preserveOwnedLaunch: boolean,
): Promise<DaemonInstance | null> {
  const instance = await readDaemonInstance(home);
  if (!instance && ownedLaunch && !recovering && !preserveOwnedLaunch)
    return readDaemonAfterRecovery(home);
  return instance;
}

async function stopDesktopDaemonConditionally(
  reason: "quit" | "version_mismatch",
  recovering = false,
  onShutdownRequested?: () => void,
): Promise<ManagerBackgroundDisposition | { kind: "not_owned" }> {
  const home = getAmbleHome();
  const mandatoryStoreQuit =
    reason === "quit" && desktopHostDistribution().edition === "mac-app-store-host";
  const instance = await readDaemonForConditionalStop(home, recovering, mandatoryStoreQuit);
  if (mandatoryStoreQuit) assertStoreQuitLock(instance);
  if (!instance) return { kind: "stopped" };
  const { owned, allowed } = await stopAuthority(instance, home, reason);
  if (!allowed) return { kind: "not_owned" };
  const watchdog = recovering ? null : recoveryWatchdog;
  if (watchdog) {
    recoveryWatchdog = null;
    await watchdog.stop();
  }
  const captured = instance;
  if (mandatoryStoreQuit) {
    // The captured instance and existing quit authority prevent stopping a
    // different installation. This edition has no consented background host.
    return stopStoreDaemon(home, captured, owned, onShutdownRequested);
  }
  const disposition = await stopManagerDaemonIfIdle(
    captured,
    reason === "quit" ? "desktop_quit" : "automatic_replacement",
    {
      current: () => readDaemonInstance(home),
      request: (request, signal) =>
        requestManagerLifecycleStop(
          {
            home,
            listen: captured.listen ?? null,
            desktopManaged: captured.desktopManaged === true,
          },
          request,
          signal,
        ),
      waitForExit: async () => {
        const { waitForDaemonInstanceExit } = await loadDaemonControl();
        return waitForDaemonInstanceExit(home, { instance: captured, timeoutMs: 15_000 });
      },
      newRequestId: randomUUID,
      onShutdownRequested,
    },
  );
  if (disposition.kind === "stopped") {
    if (owned && ownedLaunch && isSameDaemonInstance(ownedLaunch.instance, captured))
      ownedLaunch = null;
    invalidateDesktopStatusMemos();
  } else {
    logDesktopDaemonLifecycle("retaining captured supervisor", {
      reason,
      pid: captured.pid,
      disposition: disposition.kind,
      code: disposition.kind === "uncertain" ? disposition.code : disposition.reason,
    });
    if (owned && !daemonManagementQuitting) watchOwnedDaemon();
  }
  return disposition;
}

export function stopDesktopDaemonForQuit(
  onShutdownRequested: () => void,
): Promise<ManagerBackgroundDisposition | { kind: "not_owned" }> {
  return stopDesktopDaemonConditionally("quit", false, onShutdownRequested);
}

export interface StopCapturedDaemonInput {
  home: string;
  instance: DaemonInstance;
  reason: DesktopDaemonStopReason;
  keepTerminals: boolean;
  stopInstance?: typeof stopDaemonInstance;
  runCliJson?: typeof runExternalCliJsonCommand;
  log?: typeof logDesktopDaemonLifecycle;
}

/** Stops the supervisor desktop captured, keeping its terminals when asked and supported. */
export async function stopCapturedDaemon(input: StopCapturedDaemonInput): Promise<void> {
  const stopInstance = input.stopInstance ?? (await loadDaemonControl()).stopDaemonInstance;
  const runCliJson = input.runCliJson ?? runExternalCliJsonCommand;
  const logLifecycle = input.log ?? logDesktopDaemonLifecycle;
  const stop = (keep: boolean) =>
    stopInstance(input.home, {
      instance: input.instance,
      timeoutMs: 15_000,
      keepTerminals: keep,
      requestShutdown: async (ready) => {
        await runCliJson([
          "daemon",
          "stop",
          "--host",
          ready.ownerEndpoint ?? ready.listen,
          ...(keep ? ["--keep-terminals"] : []),
          "--json",
        ]);
      },
    });
  try {
    await stop(input.keepTerminals);
  } catch (error) {
    // The CLI refuses a keep stop before sending anything when the daemon predates the feature;
    // that daemon closes terminals on every stop, as every upgrade did before.
    if (
      !input.keepTerminals ||
      !(error instanceof ExternalCliCommandError) ||
      error.code !== "TERMINALS_KEEP_UNSUPPORTED"
    ) {
      throw error;
    }
    const version = typeof error.error?.version === "string" ? error.error.version : "unknown";
    logLifecycle(`daemon v${version} cannot keep terminals; stopping it and closing them`, {
      reason: input.reason,
      pid: input.instance.pid,
    });
    await stop(false);
  }
}

/**
 * Whether a desktop stop keeps the daemon's terminals running for the daemon that replaces it.
 * Only when one comes straight back (an app update, a version-mismatch restart). Quit, Settings,
 * host removal and manual stops close terminals. On Windows the worker runs from a copy of the
 * executable in the home's terminal-worker runtime directory, so it does not lock the install
 * folder the NSIS update replaces.
 */
export function keepsTerminalsOnStop(
  reason: DesktopDaemonStopReason,
  _platform: NodeJS.Platform,
): boolean {
  return isReplacement(reason);
}

async function restartDaemon(): Promise<DesktopDaemonStatus> {
  await runExternalCliJsonCommand(["daemon", "restart", "--home", getAmbleHome(), "--json"]);
  invalidateDesktopStatusMemos();
  return resolveDesktopDaemonStatus();
}

function getDaemonLogs(): DesktopDaemonLogs {
  const logPath = logFilePath();
  return {
    logPath,
    contents: tailFile(logPath, 100),
  };
}

async function getCliDaemonStatus(): Promise<string> {
  return await runExternalCliTextCommand(["daemon", "status", "--home", getAmbleHome()]);
}

/**
 * Diagnose and repair the startup files for this home, then let the caller retry
 * through the normal start path. Repair never starts or stops a process itself.
 */
async function repairStartupFilesForHome(): Promise<StartupFileRepairResult> {
  const home = getAmbleHome();
  const result = await repairStartupFiles(home, {
    // A start already in flight may be publishing its own lock right now.
    isStartInFlight: (target) => pendingDaemonStarts.has(target),
  });
  if (result.code === "REPAIRED") {
    // A replaced lock is a lifecycle change; no status memo may outlive it.
    invalidateDesktopStatusMemos();
  }
  return result;
}

async function getLocalDaemonVersion(): Promise<{ version: string | null; error: string | null }> {
  const status = await resolveDesktopDaemonStatus();
  if (status.status !== "running") {
    return { version: null, error: "Daemon is not running." };
  }
  return {
    version: status.version,
    error: status.version ? null : "Running daemon did not report a version.",
  };
}

let hostUpdateBridge: HostUpdateBridge | null = null;

// Amble: remote clients update a desktop-managed host through this app's own updater.
async function replaceHostUpdateBridge(
  previous: HostUpdateBridge | null,
): Promise<HostUpdateBridge | null> {
  await previous?.close().catch(() => undefined);
  try {
    return await startHostUpdateBridge({
      currentVersion: () => resolveDesktopAppVersion(),
      releaseChannel: () => resolveRequestedReleaseChannel(undefined),
      check: async (input) =>
        (await loadAutoUpdater()).checkForAppUpdate({ ...input, intent: "manual" }),
      install: async (input, onBeforeQuit) =>
        (await loadAutoUpdater()).downloadAndInstallUpdate(input, onBeforeQuit),
      stopDaemon: async () => {
        await stopDesktopDaemon("app_update");
      },
    });
  } catch (error) {
    console.warn("[auto-updater] Remote host update bridge is unavailable:", error);
    return null;
  }
}

async function resolveRequestedReleaseChannel(
  args: Record<string, unknown> | undefined,
): Promise<AppReleaseChannel> {
  const explicit = parseReleaseChannel(args);
  if (explicit) return explicit;
  try {
    return (await getDesktopSettingsStore().get()).releaseChannel;
  } catch (error) {
    console.warn(
      "[auto-updater] Failed to read release channel from desktop settings, defaulting to stable:",
      error,
    );
    return "stable";
  }
}

// ---------------------------------------------------------------------------
// IPC registration
// ---------------------------------------------------------------------------

export function createDaemonCommandHandlers(options?: {
  attachments?: DesktopAttachmentManager;
  outputMute?: OutputMuteController;
}): Record<string, DesktopCommandHandler> {
  const attachments = options?.attachments ?? createDesktopAttachmentManager();
  const crossHostAgentBridge = new DesktopCrossHostAgentBridge(
    (route, body) => requestLocalOwner("cross-host-agent", route, body),
    log,
  );
  const settingsHandlers = createDesktopSettingsCommandHandlers({
    settingsStore: getDesktopSettingsStore(),
  });
  const profileHandlers = createRealProfileCommandHandlers(settingsHandlers, {
    localServerId: async () => (await resolveDesktopDaemonStatus()).serverId || null,
  });
  return {
    ...(options?.outputMute
      ? createOutputMuteCommandHandlers({ controller: options.outputMute })
      : {}),
    ...settingsHandlers,
    ...profileHandlers,
    ...createScreenAskCommandHandlers({ ...settingsHandlers, ...profileHandlers }),
    ...createOpenOnStartupCommandHandlers({
      platform: process.platform,
      isPackaged: app.isPackaged,
      executablePath: process.execPath,
      loginItems: app,
    }),
    desktop_get_runtime_info: () => ({
      appVersion: resolveDesktopAppVersion(),
      runningUnderARM64Translation: isRunningUnderARM64Translation(),
    }),
    desktop_daemon_status: () => resolveDesktopDaemonStatus(),
    start_desktop_daemon: () => startDaemon(),
    stop_desktop_daemon: (args) =>
      stopDesktopDaemon(
        parseDesktopDaemonStopReason(args),
        typeof args?.pid === "number" && typeof args.startedAt === "string"
          ? { pid: args.pid, startedAt: args.startedAt }
          : undefined,
      ),
    restart_desktop_daemon: () => restartDaemon(),
    desktop_daemon_logs: () => getDaemonLogs(),
    repair_startup_files: () => repairStartupFilesForHome(),
    desktop_sandbox_diagnostics: () =>
      readSandboxStatus({
        platform: process.platform,
        hasNoSandboxSwitch: app.commandLine.hasSwitch("no-sandbox"),
        environment: process.env,
      }),
    desktop_mac_permissions: () => getMacDesktopPermissions(),
    desktop_open_mac_permission_pane: (args) => openMacPermissionPane(args),
    desktop_app_logs: () => getDesktopAppLogs(),
    desktop_update_diagnostics: () => getDesktopUpdaterDiagnostics(),
    desktop_get_system_idle_time: () => powerMonitor.getSystemIdleTime() * 1000,
    desktop_get_host_lock_state: () => getHostLockState(),
    cli_daemon_status: () => getCliDaemonStatus(),
    write_attachment_base64: (args, context) =>
      attachments.writeAttachmentBase64(args ?? {}, context?.senderWebContentsId),
    write_attachment_bytes: (args, context) =>
      attachments.writeAttachmentBytes(args ?? {}, context?.senderWebContentsId),
    copy_attachment_file: (args, context) =>
      attachments.copyAttachmentFileToManagedStorage(args ?? {}, context?.senderWebContentsId),
    read_file_base64: (args, context) =>
      attachments.readManagedFileBase64(args ?? {}, context?.senderWebContentsId),
    find_attachment_file: (args, context) =>
      attachments.findManagedAttachmentFile(args ?? {}, context?.senderWebContentsId),
    delete_attachment_file: (args, context) =>
      attachments.deleteManagedAttachmentFile(args ?? {}, context?.senderWebContentsId),
    garbage_collect_attachment_files: (args, context) =>
      attachments.garbageCollectManagedAttachmentFiles(args ?? {}, context?.senderWebContentsId),
    open_local_daemon_transport: (args, context) =>
      windowTransport(context?.senderWebContentsId).open(args),
    send_local_daemon_transport_message: (args, context) => {
      return windowTransport(context?.senderWebContentsId).send(
        args as { sessionId: string; text?: string; binaryBase64?: string },
      );
    },
    close_local_daemon_transport: (args, context) => {
      const sessionId =
        typeof args === "object" && args !== null && "sessionId" in args
          ? (args as { sessionId: string }).sessionId
          : "";
      if (sessionId) windowTransport(context?.senderWebContentsId).close(sessionId);
    },
    check_app_update: async (args) => {
      const currentVersion = resolveDesktopAppVersion();
      const releaseChannel = await resolveRequestedReleaseChannel(args);
      const intent = parseAppUpdateCheckIntent(args);
      const { checkForAppUpdate } = await loadAutoUpdater();
      return checkForAppUpdate({
        currentVersion,
        releaseChannel,
        intent,
      });
    },

    install_app_update: async (args) => {
      await options?.outputMute?.restoreAll();
      const currentVersion = resolveDesktopAppVersion();
      const { downloadAndInstallUpdate } = await loadAutoUpdater();
      return downloadAndInstallUpdate(
        { currentVersion, releaseChannel: await resolveRequestedReleaseChannel(args) },
        async () => {
          await stopDesktopDaemon("app_update");
        },
      );
    },
    get_local_daemon_version: () => getLocalDaemonVersion(),
    install_cli: () => installCli(),
    uninstall_cli: () => uninstallCli(),
    get_cli_install_status: () => getCliInstallStatus(),
    cross_host_agent_bridge_start: (_args, context) => {
      if (!context?.sender) throw new Error("CROSS_HOST_RESPONDER_DENIED");
      return crossHostAgentBridge.start(context.sender);
    },
    cross_host_agent_bridge_respond: (args, context) => {
      if (!context?.sender) throw new Error("CROSS_HOST_RESPONDER_DENIED");
      return crossHostAgentBridge.respond(context.sender, args?.result);
    },
    cross_host_agent_bridge_authorize: (args, context) => {
      if (!context?.sender || typeof args?.requestId !== "string")
        throw new Error("CROSS_HOST_RESPONDER_DENIED");
      return args.includeCallerRole === true
        ? crossHostAgentBridge.authorization(context.sender, args.requestId)
        : crossHostAgentBridge.authorize(context.sender, args.requestId);
    },
    cross_host_agent_bridge_stop: (_args, context) => {
      if (!context?.sender) throw new Error("CROSS_HOST_RESPONDER_DENIED");
      return crossHostAgentBridge.stop(context.sender);
    },
    read_legacy_skill_selection: () => readLegacySkillSelection(),
    delete_legacy_skill_selection: () => deleteLegacySkillSelection(),
  };
}

export function registerDaemonManager(
  isTrustedRequest: (event: Electron.IpcMainInvokeEvent) => boolean,
  options?: { attachments?: DesktopAttachmentManager; outputMute?: OutputMuteController },
): void {
  ipcMain.handle(
    "paseo:invoke",
    createDesktopInvokeHandler(createDaemonCommandHandlers(options), isTrustedRequest),
  );
}

export function createDesktopInvokeHandler(
  handlers: Record<string, DesktopCommandHandler>,
  isTrustedRequest: (event: Electron.IpcMainInvokeEvent) => boolean,
) {
  return async (
    event: Electron.IpcMainInvokeEvent,
    command: string,
    args?: Record<string, unknown>,
  ) => {
    if (!isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    if (command === "install_cli") assertHostOperation(desktopHostDistribution(), "cli-install");
    const handler = handlers[command];
    if (!handler) {
      throw new Error(`Unknown desktop command: ${command}`);
    }
    return await handler(args, {
      senderWebContentsId: event.sender?.id,
      sender: event.sender,
    });
  };
}
