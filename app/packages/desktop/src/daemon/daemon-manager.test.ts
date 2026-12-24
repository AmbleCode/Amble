// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDesktopAttachmentManager } from "../features/attachments";
import { DEFAULT_DESKTOP_SETTINGS } from "../settings/desktop-settings";
import { ExternalCliCommandError } from "./cli/external";
import { isTrustedAppIpc } from "../window/trusted-app.js";
import { ManagerLifecycleResultSchema } from "@getpaseo/protocol/manager-lifecycle";
import { DaemonInstanceError, type DaemonInstance } from "@getpaseo/server/daemon-control";
import {
  createDaemonCommandHandlers,
  createDesktopInvokeHandler,
  keepsTerminalsOnStop,
  stopCapturedDaemon,
  stopDaemonRecoveryForQuit,
  stopDesktopDaemonForQuit,
  resumeDaemonRecoveryAfterCancelledQuit,
  type DesktopDaemonStopReason,
} from "./daemon-manager";

// Delegate the watchdog's Node timers to the same clock as lifecycle assertions.
vi.mock("node:timers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:timers")>()),
  setInterval: (callback: () => void, intervalMs: number) =>
    globalThis.setInterval(callback, intervalMs),
  clearInterval: (timer: ReturnType<typeof globalThis.setInterval>) =>
    globalThis.clearInterval(timer),
}));

it("denies a foreign-origin IPC before desktop command dispatch", async () => {
  const command = vi.fn();
  const invoke = createDesktopInvokeHandler({ open_local_daemon_transport: command }, (event) =>
    isTrustedAppIpc(event, "paseo://app"),
  );
  const frame = { url: "https://example.com/" };
  const event = {
    sender: { getType: () => "window", getURL: () => frame.url, mainFrame: frame },
    senderFrame: frame,
  } as Electron.IpcMainInvokeEvent;
  await expect(invoke(event, "open_local_daemon_transport")).rejects.toThrow("PREVIEW_IPC_DENIED");
  expect(command).not.toHaveBeenCalled();
});

it.each(["get_open_on_startup", "set_open_on_startup"])(
  "denies untrusted %s before dispatch or parsing",
  async (commandName) => {
    const handlers = createDaemonCommandHandlers();
    expect(typeof handlers[commandName]).toBe("function");
    const dispatch = vi.fn(handlers[commandName]);
    const invoke = createDesktopInvokeHandler({ [commandName]: dispatch }, () => false);
    const enabled = vi.fn(() => true);
    const args = Object.defineProperty({}, "enabled", { get: enabled });
    await expect(invoke({} as Electron.IpcMainInvokeEvent, commandName, args)).rejects.toThrow(
      "PREVIEW_IPC_DENIED",
    );
    expect(enabled).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  },
);

it("denies sandbox and macOS status IPC to an untrusted sender", async () => {
  const sandbox = vi.fn(() => ({
    enabled: false,
    reason: "fallback",
    code: "LINUX_SANDBOX_DISABLED",
  }));
  const mac = vi.fn(() => ({ screenRecording: { state: "granted", code: null } }));
  const invoke = createDesktopInvokeHandler(
    { desktop_sandbox_diagnostics: sandbox, desktop_mac_permissions: mac },
    (event) => isTrustedAppIpc(event, "paseo://app"),
  );
  const foreignFrame = { url: "https://example.com/" };
  const foreign = {
    sender: { getType: () => "window", getURL: () => foreignFrame.url, mainFrame: foreignFrame },
    senderFrame: foreignFrame,
  } as Electron.IpcMainInvokeEvent;
  await expect(invoke(foreign, "desktop_sandbox_diagnostics")).rejects.toThrow(
    "PREVIEW_IPC_DENIED",
  );
  await expect(invoke(foreign, "desktop_mac_permissions")).rejects.toThrow("PREVIEW_IPC_DENIED");
  expect(sandbox).not.toHaveBeenCalled();
  expect(mac).not.toHaveBeenCalled();
});

const mocks = vi.hoisted(() => ({
  edition: "direct" as "direct" | "mac-app-store-host",
  paseoHome: "",
  settingsError: null as Error | null,
  settings: {
    releaseChannel: "stable" as "stable" | "beta",
    updates: {
      mode: "automatic" as "automatic" | "notify" | "off",
    },
    notifications: {
      playSound: true,
    },
    daemon: {
      manageBuiltInDaemon: true,
      keepRunningAfterQuit: true,
    },
  },
  checkForAppUpdate: vi.fn(),
  downloadAndInstallUpdate: vi.fn(),
  runExternalCliJsonCommand: vi.fn(),
  runExternalCliTextCommand: vi.fn(),
  createNodeEntrypointInvocation: vi.fn(() => ({
    command: "node",
    args: [],
    env: {},
  })),
  resolvePackagedFastlaneToolchainDir: vi.fn<() => string | null>(() => null),
  spawnProcess: vi.fn(),
  startDaemonInstance: vi.fn(),
  stopDaemonInstance: vi.fn(),
  readDaemonInstance: vi.fn(),
  waitForDaemonInstanceExit: vi.fn(),
  lifecycleRequest: vi.fn(),
  isSameDaemonInstance: vi.fn((a, b) => a.pid === b.pid && a.startedAt === b.startedAt),
  repairStartupFiles: vi.fn(),
  logInfo: vi.fn(),
  logError: vi.fn(),
  appLogPath: "",
  getElectronLogFile: vi.fn(),
}));

vi.mock("electron", () => ({
  app: {
    getPath: vi.fn(() => mocks.paseoHome),
    getVersion: vi.fn(() => "1.2.3"),
    isPackaged: true,
  },
  autoUpdater: undefined,
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn() },
  powerMonitor: { getSystemIdleTime: vi.fn(() => 0) },
}));

vi.mock("electron-updater", () => ({ autoUpdater: {} }));

vi.mock("../features/host-presence/mac-app-store/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  desktopHostDistribution: () => ({ edition: mocks.edition, resourcesPath: null }),
}));

vi.mock("electron-log/main", () => ({
  default: {
    info: mocks.logInfo,
    error: mocks.logError,
    transports: {
      file: {
        getFile: mocks.getElectronLogFile,
      },
    },
  },
}));

vi.mock("@getpaseo/server/daemon-control", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  spawnProcess: mocks.spawnProcess,
  startDaemonInstance: mocks.startDaemonInstance,
  stopDaemonInstance: mocks.stopDaemonInstance,
  readDaemonInstance: mocks.readDaemonInstance,
  isSameDaemonInstance: mocks.isSameDaemonInstance,
  waitForDaemonInstanceExit: mocks.waitForDaemonInstanceExit,
}));

vi.mock("@getpaseo/server/daemon-files", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolvePaseoHome: () => mocks.paseoHome,
  readDaemonInstance: mocks.readDaemonInstance,
  isSameDaemonInstance: mocks.isSameDaemonInstance,
}));

// Only the native request and wait-only OS boundary are injected; policy stays production.
vi.mock(
  "../features/manager-suite/manager-background-lifecycle/index.js",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    requestManagerLifecycleStop: mocks.lifecycleRequest,
  }),
);

vi.mock("../settings/desktop-settings-electron.js", () => ({
  getDesktopSettingsStore: () => ({
    get: async () => {
      if (mocks.settingsError) {
        throw mocks.settingsError;
      }
      return mocks.settings;
    },
    patch: vi.fn(),
    migrateLegacyRendererSettings: vi.fn(),
  }),
}));

vi.mock("./runtime-paths.js", () => ({
  createNodeEntrypointInvocation: mocks.createNodeEntrypointInvocation,
  resolvePackagedFastlaneToolchainDir: mocks.resolvePackagedFastlaneToolchainDir,
  resolvePackagedBaguetteDir: vi.fn(() => null),
  resolvePackagedServeSimDir: vi.fn(() => null),
  resolveDaemonRunnerEntrypoint: vi.fn(() => ({
    entryPath: path.join(mocks.paseoHome, "daemon.js"),
    execArgv: [],
  })),
}));

vi.mock("../features/auto-updater.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  checkForAppUpdate: mocks.checkForAppUpdate,
  downloadAndInstallUpdate: mocks.downloadAndInstallUpdate,
}));

vi.mock("./cli/external.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  runExternalCliJsonCommand: mocks.runExternalCliJsonCommand,
  runExternalCliTextCommand: mocks.runExternalCliTextCommand,
}));

// The startup file repair owns its own file behavior; these tests cover the wiring.
vi.mock("./startup-file-repair.js", () => ({
  repairStartupFiles: mocks.repairStartupFiles,
}));

// Keep lifecycle fixtures at the status-reader seam. Production local status no
// longer starts a CLI process; its real IPC/auth behavior has separate tests.
vi.mock("./local-status.js", () => ({
  readLocalDaemonStatus: (home: string) =>
    mocks.runExternalCliJsonCommand(["daemon", "status", "--home", home, "--json"]),
}));

/** The real lock reader. The daemon-control entry re-exports the mocked one, so ask the files module. */
function realDaemonFiles() {
  return vi.importActual<typeof import("@getpaseo/server/daemon-files")>(
    "@getpaseo/server/daemon-files",
  );
}

/** A published daemon lock; the identity every memoized status is revalidated against. */
function liveLock(overrides: Record<string, unknown> = {}) {
  return {
    pid: 101,
    startedAt: "2026-09-30T11:00:00.000Z",
    hostname: hostname(),
    uid: 0,
    listen: "127.0.0.1:6777",
    serverId: "host-a",
    desktopManaged: true,
    ...overrides,
  };
}

/** Status probes only; start, stop and restart are separate CLI invocations. */
function statusProbeCount(): number {
  return mocks.runExternalCliJsonCommand.mock.calls.filter(
    (call) => Array.isArray(call[0]) && call[0][1] === "status",
  ).length;
}

describe("daemon-manager commands", () => {
  let fixtureRoot: string;
  let originalPaseoHome: string | undefined;

  beforeEach(() => {
    mocks.edition = "direct";
    fixtureRoot = mkdtempSync(path.join(tmpdir(), "paseo daemon manager "));
    originalPaseoHome = process.env.PASEO_HOME;
    mocks.paseoHome = path.join(fixtureRoot, "home");
    process.env.PASEO_HOME = mocks.paseoHome;
    mocks.appLogPath = path.join(fixtureRoot, "main.log");
    mocks.settingsError = null;
    mocks.settings = DEFAULT_DESKTOP_SETTINGS;
    mocks.checkForAppUpdate.mockReset();
    mocks.downloadAndInstallUpdate.mockReset();
    mocks.runExternalCliJsonCommand.mockReset();
    mocks.runExternalCliTextCommand.mockReset();
    mocks.createNodeEntrypointInvocation.mockReset();
    mocks.createNodeEntrypointInvocation.mockReturnValue({ command: "node", args: [], env: {} });
    mocks.resolvePackagedFastlaneToolchainDir.mockReset();
    mocks.resolvePackagedFastlaneToolchainDir.mockReturnValue(null);
    mocks.spawnProcess.mockReset();
    mocks.startDaemonInstance.mockReset();
    mocks.stopDaemonInstance.mockReset();
    mocks.readDaemonInstance.mockReset();
    mocks.waitForDaemonInstanceExit.mockReset();
    mocks.waitForDaemonInstanceExit.mockImplementation(async (_home, { instance }) => ({
      action: "stopped",
      pid: instance.pid,
    }));
    mocks.lifecycleRequest.mockReset();
    mocks.lifecycleRequest.mockImplementation(async (_target, request) =>
      ManagerLifecycleResultSchema.parse({
        version: 1,
        requestId: request.requestId,
        instance: request.expectedInstance,
        kind: "shutdown_requested",
      }),
    );
    mocks.repairStartupFiles.mockReset();
    mocks.repairStartupFiles.mockResolvedValue({
      code: "NOT_NEEDED_NO_FILE",
      file: null,
      backupPath: null,
      sizeBytes: null,
      corruption: null,
      ownership: { evidence: "none", reason: null, pid: null, lockUnreadable: true, probes: [] },
      error: null,
    });
    mocks.logInfo.mockReset();
    mocks.logError.mockReset();
    mocks.getElectronLogFile.mockReset();
    mocks.getElectronLogFile.mockReturnValue({ path: mocks.appLogPath });
  });

  afterEach(() => {
    if (originalPaseoHome === undefined) {
      delete process.env.PASEO_HOME;
    } else {
      process.env.PASEO_HOME = originalPaseoHome;
    }
    rmSync(fixtureRoot, { recursive: true, force: true });
  });

  it("Store quit preserves a live owned PID across a missing or replaced lock and permits a confirmed retry", async () => {
    mocks.edition = "mac-app-store-host";
    const lock = liveLock({ pid: process.pid });
    let published: ReturnType<typeof liveLock> | null = null;
    mocks.readDaemonInstance.mockImplementation(async () => published);
    mocks.runExternalCliJsonCommand.mockImplementation(async () =>
      published
        ? { localDaemon: "running", ...published, daemonVersion: "1.2.3" }
        : { localDaemon: "stopped" },
    );
    mocks.startDaemonInstance.mockImplementation(async (input) => {
      published = lock;
      input.onAcquired(lock);
    });
    await createDaemonCommandHandlers().start_desktop_daemon();
    await stopDaemonRecoveryForQuit();
    try {
      published = null;
      await expect(stopDesktopDaemonForQuit(vi.fn())).rejects.toThrow(
        "MAC_APP_STORE_QUIT_STOP_UNCONFIRMED",
      );
      published = { ...lock, pid: process.pid + 1, startedAt: "different" };
      await expect(stopDesktopDaemonForQuit(vi.fn())).rejects.toThrow(
        "MAC_APP_STORE_QUIT_STOP_UNCONFIRMED",
      );
      expect(mocks.stopDaemonInstance).not.toHaveBeenCalled();
      expect(mocks.lifecycleRequest).not.toHaveBeenCalled();
      published = lock;
      await expect(stopDesktopDaemonForQuit(vi.fn())).resolves.toEqual({ kind: "stopped" });
      expect(mocks.stopDaemonInstance).toHaveBeenCalledOnce();
      expect(mocks.stopDaemonInstance.mock.calls[0]?.[1].instance).toMatchObject({
        pid: process.pid,
        startedAt: lock.startedAt,
      });
    } finally {
      mocks.edition = "direct";
      resumeDaemonRecoveryAfterCancelledQuit();
    }
  });

  it("launches the bundled daemon with the installed Amble app version", async () => {
    mocks.runExternalCliJsonCommand.mockResolvedValue({ localDaemon: "stopped" });
    const handlers = createDaemonCommandHandlers();
    await handlers.start_desktop_daemon();
    expect(mocks.startDaemonInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        desktopManaged: true,
        env: expect.objectContaining({
          LYRE_APP_VERSION: "1.2.3",
        }),
      }),
    );
  });

  it("shares a cold launch across concurrent desktop start callers", async () => {
    mocks.runExternalCliJsonCommand.mockResolvedValue({ localDaemon: "stopped" });
    let finishLaunch!: () => void;
    const launching = new Promise<void>((resolve) => {
      finishLaunch = resolve;
    });
    mocks.startDaemonInstance.mockImplementation(() => launching);
    const handlers = createDaemonCommandHandlers();
    const first = handlers.start_desktop_daemon();
    const second = handlers.start_desktop_daemon();
    await vi.waitFor(() => expect(mocks.startDaemonInstance).toHaveBeenCalled());
    const launchCount = mocks.startDaemonInstance.mock.calls.length;
    finishLaunch();
    await Promise.all([first, second]);
    expect(launchCount).toBe(1);
  });

  it("repairs the startup files for this home and reports a start already in flight", async () => {
    mocks.runExternalCliJsonCommand.mockResolvedValue({ localDaemon: "stopped" });
    let finishLaunch!: () => void;
    const launching = new Promise<void>((resolve) => {
      finishLaunch = resolve;
    });
    mocks.startDaemonInstance.mockImplementation(() => launching);
    const handlers = createDaemonCommandHandlers();

    await expect(handlers.repair_startup_files()).resolves.toMatchObject({
      code: "NOT_NEEDED_NO_FILE",
    });
    const deps = mocks.repairStartupFiles.mock.calls[0]?.[1] as {
      isStartInFlight: (home: string) => boolean;
    };
    expect(mocks.repairStartupFiles).toHaveBeenCalledWith(
      mocks.paseoHome,
      expect.objectContaining({ isStartInFlight: expect.any(Function) }),
    );
    expect(deps.isStartInFlight(mocks.paseoHome)).toBe(false);

    const starting = handlers.start_desktop_daemon();
    await vi.waitFor(() => expect(mocks.startDaemonInstance).toHaveBeenCalled());
    expect(deps.isStartInFlight(mocks.paseoHome)).toBe(true);

    finishLaunch();
    await starting;
    expect(deps.isStartInFlight(mocks.paseoHome)).toBe(false);
  });

  it("does not launch another supervisor when its current status could not be determined", async () => {
    mocks.runExternalCliJsonCommand.mockRejectedValue(
      new Error("DAEMON_REQUEST_TIMEOUT: Host status timed out."),
    );
    await expect(createDaemonCommandHandlers().start_desktop_daemon()).rejects.toThrow(
      "DAEMON_REQUEST_TIMEOUT",
    );
    expect(mocks.startDaemonInstance).not.toHaveBeenCalled();
  });

  it("returns starting after the initial readiness window without converting it to a launch failure", async () => {
    const starting = liveLock({ listen: null, serverId: null });
    mocks.runExternalCliJsonCommand.mockResolvedValue({ localDaemon: "not_ready", ...starting });
    await expect(createDaemonCommandHandlers().start_desktop_daemon()).resolves.toMatchObject({
      status: "starting",
      pid: starting.pid,
      serverId: "",
      listen: null,
    });
    expect(mocks.startDaemonInstance).not.toHaveBeenCalled();
  });

  it("preserves readiness failure before a supervisor has published its lock and permits a later retry", async () => {
    mocks.runExternalCliJsonCommand.mockResolvedValue({ localDaemon: "stopped" });
    mocks.startDaemonInstance.mockRejectedValueOnce(
      new DaemonInstanceError(
        "DAEMON_NOT_READY",
        "DAEMON_NOT_READY: Supervisor has not published a lock.",
      ),
    );
    const handlers = createDaemonCommandHandlers();
    await expect(handlers.start_desktop_daemon()).rejects.toThrow("DAEMON_NOT_READY");
    await expect(handlers.start_desktop_daemon()).resolves.toMatchObject({ status: "stopped" });
    expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(2);
  });

  it("exposes the vendored fastlane toolchain to the daemon", async () => {
    mocks.runExternalCliJsonCommand.mockResolvedValue({ localDaemon: "stopped" });
    mocks.resolvePackagedFastlaneToolchainDir.mockReturnValue("/res/fastlane");
    const handlers = createDaemonCommandHandlers();
    await handlers.start_desktop_daemon();
    expect(mocks.startDaemonInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        env: expect.objectContaining({ LYRE_TOOLCHAIN_DIR: "/res/fastlane" }),
      }),
    );
  });

  it("shares one status probe across concurrent callers and reuses it while the daemon lock is unchanged", async () => {
    const running = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    mocks.readDaemonInstance.mockResolvedValue(running);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let heldOnce = true;
    mocks.runExternalCliJsonCommand.mockImplementation(async () => {
      if (heldOnce) {
        heldOnce = false;
        await held;
      }
      return { localDaemon: "running", ...running, daemonVersion: "1.2.3" };
    });
    const handlers = createDaemonCommandHandlers();
    const concurrent = [handlers.desktop_daemon_status(), handlers.desktop_daemon_status()];
    // The probe revalidates the daemon lock before spawning, so it starts a
    // microtask later than the callers do.
    await vi.waitFor(() => expect(statusProbeCount()).toBe(1));
    release();
    await Promise.all(concurrent);
    expect(statusProbeCount()).toBe(1);

    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "running",
      pid: 101,
      listen: "127.0.0.1:6777",
    });
    expect(statusProbeCount()).toBe(1);
  });

  it("shares one status probe across every caller that arrives while it is in flight", async () => {
    // Startup, settings, the account tick and the pairing poll can all resolve
    // status in the same tick. One spawn covers all of them.
    const running = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    mocks.readDaemonInstance.mockResolvedValue(running);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let heldOnce = true;
    mocks.runExternalCliJsonCommand.mockImplementation(async () => {
      if (heldOnce) {
        heldOnce = false;
        await held;
      }
      return { localDaemon: "running", ...running, daemonVersion: "1.2.3" };
    });
    const handlers = createDaemonCommandHandlers();
    const concurrent = Array.from({ length: 12 }, () => handlers.desktop_daemon_status());
    await vi.waitFor(() => expect(statusProbeCount()).toBe(1));
    release();
    const statuses = await Promise.all(concurrent);
    expect(statusProbeCount()).toBe(1);
    for (const status of statuses) expect(status).toMatchObject({ pid: 101 });
  });

  it("observes a replaced supervisor immediately instead of serving the memoized status", async () => {
    let current = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    mocks.readDaemonInstance.mockImplementation(async () => current);
    mocks.runExternalCliJsonCommand.mockImplementation(async () => ({
      localDaemon: "running",
      ...current,
      daemonVersion: "1.2.3",
    }));
    const handlers = createDaemonCommandHandlers();

    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "running",
      pid: 101,
      listen: "127.0.0.1:6777",
      serverId: "host-a",
    });
    await handlers.desktop_daemon_status();
    expect(statusProbeCount()).toBe(1);

    // A new supervisor republishes the lock: new pid, listen and serverId.
    current = {
      ...liveLock({ pid: 202, startedAt: "2026-09-30T11:05:00.000Z" }),
      listen: "127.0.0.1:6799",
      serverId: "host-b",
    };
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "running",
      pid: 202,
      listen: "127.0.0.1:6799",
      serverId: "host-b",
    });
    expect(statusProbeCount()).toBe(2);
  });

  it("does not let a memoized status survive a stop and a start", async () => {
    // The lock outlives its daemon here, so the identity never moves and only an
    // explicit lifecycle invalidation can surface the stop and the restart.
    const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    let daemonAlive = true;
    mocks.readDaemonInstance.mockImplementation(async () => lock);
    mocks.runExternalCliJsonCommand.mockImplementation(async () =>
      daemonAlive
        ? { localDaemon: "running", ...lock, daemonVersion: "1.2.3" }
        : { localDaemon: "stopped", ...lock, daemonVersion: "1.2.3" },
    );
    mocks.stopDaemonInstance.mockImplementation(async () => {
      daemonAlive = false;
    });
    mocks.startDaemonInstance.mockImplementation(async (input) => {
      daemonAlive = true;
      input.onAcquired({ ...lock, listen: null, serverId: null });
    });
    const handlers = createDaemonCommandHandlers();

    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({ status: "running" });
    await handlers.desktop_daemon_status();
    expect(statusProbeCount()).toBe(1);
    // The memo is in play, so these transitions cannot come from a TTL expiry.
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "running",
      ownedByDesktop: false,
    });
    expect(statusProbeCount()).toBe(1);

    await expect(
      handlers.stop_desktop_daemon({
        reason: "manual_ipc",
        pid: 101,
        startedAt: "2026-09-30T11:00:00.000Z",
      }),
    ).resolves.toMatchObject({ status: "stopped", ownedByDesktop: false });

    await expect(handlers.start_desktop_daemon()).resolves.toMatchObject({
      status: "running",
      ownedByDesktop: true,
    });
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "running",
      ownedByDesktop: true,
    });
    await handlers.stop_desktop_daemon({ reason: "quit" });
  });

  it("refreshes a memoized status after its TTL so the live daemon version is re-read", async () => {
    vi.useFakeTimers();
    try {
      const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
      let daemonVersion = "1.2.3";
      mocks.readDaemonInstance.mockResolvedValue(lock);
      mocks.runExternalCliJsonCommand.mockImplementation(async () => ({
        localDaemon: "running",
        ...lock,
        daemonVersion,
      }));
      const handlers = createDaemonCommandHandlers();

      await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({ version: "1.2.3" });
      // The daemon version is the one field the daemon lock cannot report.
      daemonVersion = "2.0.0";
      await handlers.desktop_daemon_status();
      expect(statusProbeCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(14_999);
      await handlers.desktop_daemon_status();
      expect(statusProbeCount()).toBe(1);

      await vi.advanceTimersByTimeAsync(1);
      await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({ version: "2.0.0" });
      expect(statusProbeCount()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("observes a crashed daemon on the next request while its lock is still published", async () => {
    // A crash leaves `lyre.pid` on disk. `readDaemonInstance` reports no daemon
    // because the lock owner is gone, so the observed identity changes from the
    // live lock to no lock and the memoized "running" cannot be served. No CLI
    // process is needed once the missing owner establishes the stopped status.
    const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    let ownerAlive = true;
    mocks.readDaemonInstance.mockImplementation(async () => (ownerAlive ? lock : null));
    mocks.runExternalCliJsonCommand.mockImplementation(async () =>
      ownerAlive
        ? { localDaemon: "running", ...lock, daemonVersion: "1.2.3" }
        : { localDaemon: "stopped", pid: null, listen: null, serverId: null, hostname: null },
    );
    const handlers = createDaemonCommandHandlers();

    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "running",
      pid: 101,
    });
    await handlers.desktop_daemon_status();
    expect(statusProbeCount()).toBe(1);

    ownerAlive = false;
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "stopped",
      pid: null,
      listen: null,
    });
    expect(statusProbeCount()).toBe(1);
  });

  it("observes a worker restart and a republished port inside a live supervisor", async () => {
    // The supervisor keeps its pid and startedAt across a worker crash, so only
    // the listen it publishes (null while the worker is down, then the new port)
    // distinguishes the states.
    let lock: DaemonInstance = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    mocks.readDaemonInstance.mockImplementation(async () => lock);
    mocks.runExternalCliJsonCommand.mockImplementation(async () => ({
      localDaemon: lock.listen ? "running" : "not_ready",
      ...lock,
      daemonVersion: "1.2.3",
    }));
    const handlers = createDaemonCommandHandlers();

    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "running",
      listen: "127.0.0.1:6777",
    });
    expect(statusProbeCount()).toBe(1);

    lock = { ...lock, listen: null, serverId: null };
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "starting",
      listen: null,
    });
    expect(statusProbeCount()).toBe(2);

    lock = { ...lock, listen: "127.0.0.1:6801", serverId: "host-a2" };
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "running",
      listen: "127.0.0.1:6801",
      serverId: "host-a2",
    });
    expect(statusProbeCount()).toBe(3);
  });

  it("observes a host identity change under an otherwise unchanged lock", async () => {
    let serverId = "host-a";
    const lock = { ...liveLock(), listen: "127.0.0.1:6777" };
    mocks.readDaemonInstance.mockImplementation(async () => ({ ...lock, serverId }));
    mocks.runExternalCliJsonCommand.mockImplementation(async () => ({
      localDaemon: "running",
      ...lock,
      serverId,
      daemonVersion: "1.2.3",
    }));
    const handlers = createDaemonCommandHandlers();

    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({ serverId: "host-a" });
    expect(statusProbeCount()).toBe(1);

    // A regenerated host identity is reported from the next request, inside the TTL.
    serverId = "host-b";
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({ serverId: "host-b" });
    expect(statusProbeCount()).toBe(2);
  });

  it("never memoizes a failed probe", async () => {
    const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    mocks.readDaemonInstance.mockResolvedValue(lock);
    mocks.runExternalCliJsonCommand.mockRejectedValue(new Error("spawn ENOENT"));
    const handlers = createDaemonCommandHandlers();

    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "errored",
      error: "spawn ENOENT",
    });
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({ status: "errored" });
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({ status: "errored" });
    expect(statusProbeCount()).toBe(3);
  });

  it("never reuses a memo when the daemon lock cannot be read", async () => {
    // A lock nobody can vouch for is not evidence that the daemon is unchanged.
    const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    mocks.readDaemonInstance.mockRejectedValue(
      Object.assign(new Error("Cannot read daemon state"), { code: "DAEMON_STATE_READ_FAILED" }),
    );
    mocks.runExternalCliJsonCommand.mockImplementation(async () => ({
      localDaemon: "running",
      ...lock,
      daemonVersion: "1.2.3",
    }));
    const handlers = createDaemonCommandHandlers();

    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({ status: "running" });
    await handlers.desktop_daemon_status();
    expect(statusProbeCount()).toBe(2);
  });

  it("does not reuse one home's memoized status for another home", async () => {
    const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    mocks.readDaemonInstance.mockResolvedValue(lock);
    mocks.runExternalCliJsonCommand.mockImplementation(async () => ({
      localDaemon: "running",
      ...lock,
      daemonVersion: "1.2.3",
    }));
    const handlers = createDaemonCommandHandlers();

    const firstHome = mocks.paseoHome;
    await handlers.desktop_daemon_status();
    expect(statusProbeCount()).toBe(1);
    mocks.paseoHome = path.join(fixtureRoot, "other-home");
    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
      status: "running",
      home: mocks.paseoHome,
    });
    expect(statusProbeCount()).toBe(2);

    mocks.paseoHome = firstHome;
    await handlers.desktop_daemon_status();
    expect(statusProbeCount()).toBe(2);
  });

  it("drops memoized ownership when a foreign supervisor takes the home over, even if the lock identity returns unchanged", async () => {
    // Ownership is desktop state, not lock state: a foreign supervisor can take a
    // home over without moving the lock, and it can take it back over. Only the
    // explicit invalidation notices, so the memoized "owned by this desktop"
    // answer must not outlive it.
    vi.useFakeTimers();
    try {
      const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
      let daemonAlive = false;
      let published: typeof lock | { pid: number; startedAt: string } = lock;
      mocks.readDaemonInstance.mockImplementation(async () => published);
      mocks.runExternalCliJsonCommand.mockImplementation(async () =>
        daemonAlive
          ? { localDaemon: "running", ...lock, daemonVersion: "1.2.3" }
          : { localDaemon: "stopped", ...lock, daemonVersion: "1.2.3" },
      );
      mocks.startDaemonInstance.mockImplementation(async (input) => {
        daemonAlive = true;
        input.onAcquired(lock);
      });
      const handlers = createDaemonCommandHandlers();

      await handlers.start_desktop_daemon();
      const ownedProbes = statusProbeCount();
      await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
        status: "running",
        ownedByDesktop: true,
      });
      // The memo is in play, so a stale ownership answer would be served.
      expect(statusProbeCount()).toBe(ownedProbes);

      published = { pid: 202, startedAt: "2026-09-30T11:05:00.000Z", desktopManaged: true };
      await vi.advanceTimersByTimeAsync(5_000);
      published = lock;
      expect(statusProbeCount()).toBe(ownedProbes);
      await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({
        status: "running",
        pid: 101,
        ownedByDesktop: false,
      });
      expect(statusProbeCount()).toBe(ownedProbes + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("re-probes after a desktop-requested restart", async () => {
    const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    mocks.readDaemonInstance.mockResolvedValue(lock);
    mocks.runExternalCliJsonCommand.mockImplementation(async (args: string[]) => {
      if (args[1] === "restart") return {};
      return { localDaemon: "running", ...lock, daemonVersion: "1.2.3" };
    });
    const handlers = createDaemonCommandHandlers();

    await handlers.desktop_daemon_status();
    expect(statusProbeCount()).toBe(1);
    await expect(handlers.restart_desktop_daemon()).resolves.toMatchObject({ status: "running" });
    expect(statusProbeCount()).toBe(2);
  });

  it("treats a retained lock whose owner is dead as no daemon at all", async () => {
    // The memo's crash detection rests on this: the lock file survives the owner,
    // and only the owner's liveness decides whether the lock still names a daemon.
    const actual = await realDaemonFiles();
    const { resolveDaemonInstancePath } = await vi.importActual<
      typeof import("@getpaseo/server/daemon-control")
    >("@getpaseo/server/daemon-control");
    const home = path.join(fixtureRoot, "real-home");
    mkdirSync(home);
    const exited = spawnSync(process.execPath, ["-e", ""]);
    const deadPid = exited.pid;
    expect(typeof deadPid).toBe("number");
    const lock = {
      pid: deadPid as number,
      startedAt: new Date().toISOString(),
      hostname: hostname(),
      uid: 0,
      listen: "127.0.0.1:6777",
      serverId: "host-a",
      desktopManaged: true,
    };
    const lockPath = resolveDaemonInstancePath(home);
    writeFileSync(lockPath, JSON.stringify(lock));
    expect(await actual.readDaemonInstance(home)).toBeNull();

    writeFileSync(lockPath, JSON.stringify({ ...lock, pid: process.pid }));
    await expect(actual.readDaemonInstance(home)).resolves.toMatchObject({ pid: process.pid });
  });

  it("bounds CLI status probes to one per TTL window under the documented caller pattern", async () => {
    // The measured storm window, driven by the callers in the record: an account
    // tick with a 1 s floor whose three awaited owner syncs each resolve status
    // (local-owner-http.ts:132), plus the 10 s direct-pairing poll. Pre-fix this
    // costs one CLI process per owner request; the memo costs one per 15 s TTL
    // window, so the probe count follows elapsed time instead of demand.
    vi.useFakeTimers();
    try {
      const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
      mocks.readDaemonInstance.mockResolvedValue(lock);
      mocks.runExternalCliJsonCommand.mockImplementation(async () => ({
        localDaemon: "running",
        ...lock,
        daemonVersion: "1.2.3",
      }));
      const handlers = createDaemonCommandHandlers();
      const windowMs = 42.5 * 60_000;
      const run = async (
        scenario: string,
        strideMs: number,
        ownerRequestsPerTick: (tick: number) => number,
      ) => {
        mocks.paseoHome = path.join(fixtureRoot, scenario);
        mocks.runExternalCliJsonCommand.mockClear();
        let ownerRequests = 0;
        for (let offset = 0; offset < windowMs; offset += strideMs) {
          await vi.advanceTimersByTimeAsync(strideMs);
          for (let i = 0; i < ownerRequestsPerTick(offset / strideMs); i += 1) {
            await handlers.desktop_daemon_status();
            ownerRequests += 1;
          }
        }
        return { ownerRequests, probes: statusProbeCount() };
      };

      const hot = await run("hot", 1_000, (tick) => 3 + (tick % 10 === 0 ? 1 : 0));
      expect(hot.ownerRequests).toBe(7_905);
      expect(hot.probes).toBe(170);

      // The rate the reported host actually produced pre-fix, 675 probes in 42.5 min.
      const observed = await run("observed", 3_780, () => 1);
      expect(observed.ownerRequests).toBe(675);
      expect(observed.probes).toBe(169);

      // Light demand costs fewer probes than the TTL allows, not more.
      const light = await run("light", 10_000, () => 1);
      expect(light.ownerRequests).toBe(255);
      expect(light.probes).toBe(128);
    } finally {
      vi.useRealTimers();
    }
  });

  it("re-reads the daemon version before a start decides to replace it", async () => {
    // The pre-flight read decides a version-mismatch replacement, so it must
    // observe the daemon now. The version is the one field the lock cannot
    // report, and the replacement is destructive.
    const lock = { ...liveLock(), listen: "127.0.0.1:6777", serverId: "host-a" };
    let daemonVersion = "1.2.3";
    let daemonAlive = true;
    mocks.readDaemonInstance.mockResolvedValue(lock);
    mocks.runExternalCliJsonCommand.mockImplementation(async () =>
      daemonAlive
        ? { localDaemon: "running", ...lock, daemonVersion }
        : { localDaemon: "stopped", ...lock, daemonVersion },
    );
    mocks.waitForDaemonInstanceExit.mockImplementation(async (_home, { instance }) => {
      daemonAlive = false;
      return { action: "stopped", pid: instance.pid };
    });
    mocks.startDaemonInstance.mockImplementation(async (input) => {
      daemonAlive = true;
      input.onAcquired(lock);
    });
    const handlers = createDaemonCommandHandlers();

    await expect(handlers.desktop_daemon_status()).resolves.toMatchObject({ version: "1.2.3" });
    daemonVersion = "0.9.0";
    await expect(handlers.start_desktop_daemon()).resolves.toMatchObject({ status: "running" });
    expect(mocks.stopDaemonInstance).not.toHaveBeenCalled();
    expect(mocks.waitForDaemonInstanceExit).toHaveBeenCalledTimes(1);
    expect(mocks.lifecycleRequest).toHaveBeenCalledWith(
      expect.objectContaining({ home: mocks.paseoHome }),
      expect.objectContaining({
        purpose: "automatic_replacement",
        expectedInstance: { hostId: "host-a", pid: 101, startedAt: lock.startedAt },
      }),
      expect.any(AbortSignal),
    );
    expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(1);
    await handlers.stop_desktop_daemon({ reason: "quit" });
  });

  it.each(["retained", "unavailable"])(
    "automatic version replacement %s preserves the captured daemon without starting or signalling",
    async (kind) => {
      const lock = liveLock();
      mocks.readDaemonInstance.mockResolvedValue(lock);
      mocks.runExternalCliJsonCommand.mockResolvedValue({
        localDaemon: "running",
        ...lock,
        daemonVersion: "0.9.0",
      });
      if (kind === "unavailable")
        mocks.lifecycleRequest.mockRejectedValue(new Error("MANAGER_UNAVAILABLE"));
      else
        mocks.lifecycleRequest.mockImplementation(async (_target, request) =>
          ManagerLifecycleResultSchema.parse({
            version: 1,
            requestId: request.requestId,
            instance: request.expectedInstance,
            kind: "retained",
            reason: "approved_manager_work",
          }),
        );
      const handlers = createDaemonCommandHandlers();
      await expect(handlers.start_desktop_daemon()).resolves.toMatchObject({
        status: "running",
        version: "0.9.0",
        pid: 101,
      });
      expect(mocks.startDaemonInstance).not.toHaveBeenCalled();
      expect(mocks.stopDaemonInstance).not.toHaveBeenCalled();
      expect(mocks.waitForDaemonInstanceExit).not.toHaveBeenCalled();
    },
  );

  it("returns the Electron main-process log tail from electron-log", () => {
    writeFileSync(
      mocks.appLogPath,
      Array.from({ length: 105 }, (_value, index) => `main log line ${index + 1}`).join("\n"),
    );
    const handlers = createDaemonCommandHandlers();

    expect(handlers.desktop_app_logs()).toEqual({
      logPath: mocks.appLogPath,
      contents: Array.from({ length: 100 }, (_value, index) => `main log line ${index + 6}`).join(
        "\n",
      ),
    });
  });

  it("exposes updater diagnostics through the desktop command boundary", () => {
    const diagnostics = createDaemonCommandHandlers().desktop_update_diagnostics();

    expect(diagnostics).toMatchObject({
      platform: process.platform,
      currentVersion: "1.2.3",
    });
  });

  it("keeps recovery after rejected confirmation and failed daemon stop", async () => {
    vi.useFakeTimers();
    try {
      let current: { pid: number; startedAt: string; desktopManaged: boolean } | null = null;
      let nextPid = 100;
      const startedAt = "2026-09-24T00:00:00.000Z";
      mocks.readDaemonInstance.mockImplementation(async () => current);
      mocks.runExternalCliJsonCommand.mockImplementation(async () =>
        current
          ? { localDaemon: "running", ...current, daemonVersion: "1.2.3" }
          : { localDaemon: "stopped" },
      );
      mocks.startDaemonInstance.mockImplementation(async (input) => {
        current = { pid: ++nextPid, startedAt, desktopManaged: true };
        input.onAcquired(current);
      });
      mocks.stopDaemonInstance.mockImplementation(async () => {
        throw new Error("stop failed");
      });
      const handlers = createDaemonCommandHandlers();
      await handlers.start_desktop_daemon();
      await expect(
        handlers.stop_desktop_daemon({ reason: "manual_ipc", pid: 101, startedAt: "stale" }),
      ).rejects.toThrow("Daemon changed since confirmation");
      await expect(handlers.stop_desktop_daemon({ reason: "settings" })).rejects.toThrow(
        "stop failed",
      );
      current = null;
      await vi.advanceTimersByTimeAsync(5_000);
      expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(2);
      mocks.stopDaemonInstance.mockImplementation(async () => {
        current = null;
      });
      await handlers.stop_desktop_daemon({ reason: "quit" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not replace a foreign supervisor that appears during recovery", async () => {
    vi.useFakeTimers();
    try {
      let current: ReturnType<typeof liveLock> | null = null;
      let nextPid = 100;
      let foreignOnNextProbe = false;
      const startedAt = "2026-09-24T00:00:00.000Z";
      mocks.readDaemonInstance.mockImplementation(async () => current);
      mocks.runExternalCliJsonCommand.mockImplementation(async () => {
        if (foreignOnNextProbe) {
          foreignOnNextProbe = false;
          current = { ...liveLock(), pid: 200, startedAt };
        }
        return current
          ? {
              localDaemon: "running",
              ...current,
              daemonVersion: current.pid === 200 ? "0.1.0" : "1.2.3",
            }
          : { localDaemon: "stopped" };
      });
      mocks.startDaemonInstance.mockImplementation(async (input) => {
        current = { ...liveLock(), pid: ++nextPid, startedAt };
        input.onAcquired(current);
      });
      mocks.stopDaemonInstance.mockImplementation(async () => {
        current = null;
      });
      mocks.waitForDaemonInstanceExit.mockImplementation(async (_home, { instance }) => {
        current = null;
        return { action: "stopped", pid: instance.pid };
      });
      const handlers = createDaemonCommandHandlers();
      await handlers.start_desktop_daemon();
      current = null;
      foreignOnNextProbe = true;
      await vi.advanceTimersByTimeAsync(5_000);
      expect(mocks.stopDaemonInstance).not.toHaveBeenCalled();
      expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(1);
      current = null;
      await handlers.start_desktop_daemon();
      current = null;
      await vi.advanceTimersByTimeAsync(5_000);
      expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(3);
      await handlers.stop_desktop_daemon({ reason: "quit" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts a new monitor after a foreign takeover and later owned launch", async () => {
    vi.useFakeTimers();
    try {
      let current: { pid: number; startedAt: string; desktopManaged: boolean } | null = null;
      let nextPid = 100;
      const startedAt = "2026-09-24T00:00:00.000Z";
      mocks.readDaemonInstance.mockImplementation(async () => current);
      mocks.runExternalCliJsonCommand.mockImplementation(async () =>
        current
          ? { localDaemon: "running", ...current, daemonVersion: "1.2.3" }
          : { localDaemon: "stopped" },
      );
      mocks.startDaemonInstance.mockImplementation(async (input) => {
        current = { pid: ++nextPid, startedAt, desktopManaged: true };
        input.onAcquired(current);
      });
      mocks.stopDaemonInstance.mockImplementation(async () => {
        current = null;
      });
      const handlers = createDaemonCommandHandlers();
      await handlers.start_desktop_daemon();
      current = { pid: 200, startedAt, desktopManaged: true };
      await vi.advanceTimersByTimeAsync(5_000);
      current = null;
      await handlers.start_desktop_daemon();
      current = null;
      await vi.advanceTimersByTimeAsync(5_000);
      expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(3);
      await handlers.stop_desktop_daemon({ reason: "quit" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not recover a missing supervisor after a requested stop", async () => {
    vi.useFakeTimers();
    try {
      let current: { pid: number; startedAt: string; desktopManaged: boolean } | null = null;
      const startedAt = "2026-09-24T00:00:00.000Z";
      mocks.readDaemonInstance.mockImplementation(async () => current);
      mocks.runExternalCliJsonCommand.mockImplementation(async () =>
        current
          ? { localDaemon: "running", ...current, daemonVersion: "1.2.3" }
          : { localDaemon: "stopped" },
      );
      mocks.startDaemonInstance.mockImplementation(async (input) => {
        current = { pid: 101, startedAt, desktopManaged: true };
        input.onAcquired(current);
      });
      const handlers = createDaemonCommandHandlers();
      await handlers.start_desktop_daemon();
      current = null;
      await handlers.stop_desktop_daemon({ reason: "settings" });
      await vi.advanceTimersByTimeAsync(10_000);
      expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("restarts an unexpectedly lost managed supervisor but stops recovery on quit", async () => {
    vi.useFakeTimers();
    let daemonAlive = false;
    let pid = 100;
    const startedAt = "2026-09-24T00:00:00.000Z";
    mocks.runExternalCliJsonCommand.mockImplementation(async () =>
      daemonAlive
        ? {
            localDaemon: "running",
            pid,
            startedAt,
            listen: "/tmp/daemon.sock",
            serverId: "host-1",
            desktopManaged: true,
          }
        : { localDaemon: "stopped" },
    );
    mocks.readDaemonInstance.mockImplementation(async () =>
      daemonAlive ? { pid, startedAt, desktopManaged: true } : null,
    );
    mocks.startDaemonInstance.mockImplementation(async (input) => {
      daemonAlive = true;
      pid += 1;
      input.onAcquired({ pid, startedAt, desktopManaged: true });
    });

    const handlers = createDaemonCommandHandlers();
    await handlers.start_desktop_daemon();
    expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(1);

    daemonAlive = false;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(2);

    mocks.settings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      daemon: { ...DEFAULT_DESKTOP_SETTINGS.daemon, manageBuiltInDaemon: false },
    };
    daemonAlive = false;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(2);
    mocks.settings = DEFAULT_DESKTOP_SETTINGS;

    await stopDaemonRecoveryForQuit();
    daemonAlive = false;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(mocks.startDaemonInstance).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("denies the startup file repair to an untrusted sender before any file is touched", async () => {
    const handlers = createDaemonCommandHandlers();
    const dispatch = vi.fn(handlers.repair_startup_files);
    const invoke = createDesktopInvokeHandler({ repair_startup_files: dispatch }, () => false);

    await expect(invoke({} as Electron.IpcMainInvokeEvent, "repair_startup_files")).rejects.toThrow(
      "PREVIEW_IPC_DENIED",
    );
    expect(dispatch).not.toHaveBeenCalled();
    expect(mocks.repairStartupFiles).not.toHaveBeenCalled();
  });

  it("reports a stopped daemon without launching the CLI when no local daemon runs", async () => {
    mkdirSync(mocks.paseoHome);
    writeFileSync(path.join(mocks.paseoHome, "server-id"), "srv_existing\n");
    mocks.runExternalCliJsonCommand.mockResolvedValue({
      home: mocks.paseoHome,
      pid: null,
      startedAt: null,
      listen: null,
      hostname: null,
      localDaemon: "stopped",
      desktopManaged: false,
      connectedDaemon: "not_probed",
    });

    const status = await createDaemonCommandHandlers().desktop_daemon_status();

    expect(status).toMatchObject({ serverId: "", status: "stopped", pid: null });
    expect(mocks.runExternalCliJsonCommand).not.toHaveBeenCalled();
  });

  it("selects owner IPC for a running local daemon even with a wildcard bind", async () => {
    mkdirSync(mocks.paseoHome);
    const instance = {
      pid: process.pid,
      startedAt: new Date().toISOString(),
      hostname: hostname(),
      uid: process.getuid?.() ?? 0,
      listen: "0.0.0.0:6799",
      ownerEndpoint: "/run/user/1000/paseo/owner-0123456789abcdef.sock",
    };
    writeFileSync(path.join(mocks.paseoHome, "paseo.pid"), JSON.stringify(instance));
    mocks.readDaemonInstance.mockImplementation((await realDaemonFiles()).readDaemonInstance);
    mocks.runExternalCliJsonCommand.mockResolvedValue({ ...instance, localDaemon: "running" });
    const status = await createDaemonCommandHandlers().desktop_daemon_status();
    expect(status.listen).toBe(instance.listen);
    expect(status.ownerEndpoint).toBe(instance.ownerEndpoint);
    // An older daemon takes the home over: a new lock that names no owner endpoint.
    const olderInstance = {
      ...instance,
      startedAt: new Date(Date.parse(instance.startedAt) + 1_000).toISOString(),
      ownerEndpoint: undefined,
    };
    writeFileSync(path.join(mocks.paseoHome, "paseo.pid"), JSON.stringify(olderInstance));
    mocks.runExternalCliJsonCommand.mockResolvedValue({ ...olderInstance, localDaemon: "running" });
    const older = await createDaemonCommandHandlers().desktop_daemon_status();
    expect(older.ownerEndpoint).toBeUndefined();
    expect(older.listen).toBe(instance.listen);
  });
  it("reports an errored daemon when the local daemon state cannot be read", async () => {
    mkdirSync(mocks.paseoHome);
    writeFileSync(path.join(mocks.paseoHome, "paseo.pid"), "garbage");
    const actual = await realDaemonFiles();
    mocks.readDaemonInstance.mockImplementation(actual.readDaemonInstance);
    mocks.runExternalCliJsonCommand.mockRejectedValue(new Error("DAEMON_STATE_READ_FAILED"));

    const status = await createDaemonCommandHandlers().desktop_daemon_status();

    expect(status).toMatchObject({ serverId: "", status: "errored", pid: null });
    expect(status).toMatchObject({ error: "DAEMON_STATE_READ_FAILED" });
  });

  it("returns a local credential only for its live managed daemon listen", async () => {
    mkdirSync(mocks.paseoHome);
    const token = "a".repeat(43);
    writeFileSync(path.join(mocks.paseoHome, "local-credential"), `${token}\n`, { mode: 0o600 });
    const lock = {
      pid: process.pid,
      startedAt: new Date().toISOString(),
      hostname: hostname(),
      uid: process.getuid?.() ?? 0,
      listen: "127.0.0.1:6799",
      desktopManaged: true,
    };
    const lockPath = path.join(mocks.paseoHome, "paseo.pid");
    writeFileSync(lockPath, JSON.stringify(lock));
    const actual = await realDaemonFiles();
    mocks.readDaemonInstance.mockImplementation(actual.readDaemonInstance);
    const handler = createDaemonCommandHandlers().desktop_local_credential;
    expect(await handler({ listen: "localhost:6799" })).toBe(token);
    expect(await handler({ listen: "remote:6799" })).toBeNull();
    writeFileSync(lockPath, JSON.stringify({ ...lock, desktopManaged: false }));
    expect(await handler({ listen: "localhost:6799" })).toBeNull();
  });

  it("delegates update checks to checkForAppUpdate even when desktop-settings.json cannot be read", async () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mocks.checkForAppUpdate.mockResolvedValue({
      hasUpdate: true,
      readyToInstall: false,
      downloading: true,
      currentVersion: "1.2.3",
      latestVersion: "1.2.4",
      body: null,
      date: null,
      errorMessage: null,
    });
    mocks.downloadAndInstallUpdate.mockResolvedValue({
      installed: true,
      version: "1.2.4",
      message: "Update downloaded.",
    });

    mocks.settingsError = new SyntaxError("Unexpected token } in JSON");
    try {
      await createDaemonCommandHandlers().check_app_update({
        intent: "manual",
        releaseChannel: "beta",
      });
      expect(mocks.checkForAppUpdate).toHaveBeenLastCalledWith({
        currentVersion: "1.2.3",
        releaseChannel: "beta",
        intent: "manual",
      });

      await createDaemonCommandHandlers().check_app_update({ intent: "automatic" });
      expect(mocks.checkForAppUpdate).toHaveBeenLastCalledWith({
        currentVersion: "1.2.3",
        releaseChannel: "stable",
        intent: "automatic",
      });

      await createDaemonCommandHandlers().install_app_update({});
      expect(mocks.downloadAndInstallUpdate).toHaveBeenLastCalledWith(
        { currentVersion: "1.2.3", releaseChannel: "stable" },
        expect.any(Function),
      );
    } finally {
      mocks.settingsError = null;
      consoleWarn.mockRestore();
    }
  }, 15_000);
});

describe("desktop stops and terminals", () => {
  const reasons: DesktopDaemonStopReason[] = [
    "manual_ipc",
    "settings",
    "host_remove",
    "quit",
    "app_update",
    "version_mismatch",
    "restart",
  ];

  it("keeps terminals only for an app update or version-mismatch restart, on every platform", () => {
    for (const platform of ["darwin", "linux", "win32"] as const) {
      expect(reasons.filter((reason) => keepsTerminalsOnStop(reason, platform))).toEqual([
        "app_update",
        "version_mismatch",
      ]);
    }
  });

  function stopHarness(runCliJson: (args: string[]) => Promise<unknown>) {
    const stops: Array<{ keepTerminals: boolean | undefined }> = [];
    const logged: string[] = [];
    const instance = {
      pid: 4242,
      startedAt: "2026-10-21T00:00:00.000Z",
      hostname: "host",
      uid: 501,
      listen: "127.0.0.1:6799",
      ownerEndpoint: "/run/user/1000/paseo/owner-0123456789abcdef.sock",
    };
    const stopInstance = (async (
      _home: string,
      options: {
        keepTerminals?: boolean;
        requestShutdown?: (ready: { listen: string }) => Promise<void>;
      },
    ) => {
      stops.push({ keepTerminals: options.keepTerminals });
      await options.requestShutdown?.(instance);
      return { action: "stopped", pid: instance.pid, forced: false, usedLifecycleRpc: true };
    }) as unknown as NonNullable<Parameters<typeof stopCapturedDaemon>[0]["stopInstance"]>;
    return {
      stops,
      logged,
      input: {
        home: "/tmp/paseo-home",
        instance,
        stopInstance,
        runCliJson,
        log: (message: string) => logged.push(message),
      } as Omit<Parameters<typeof stopCapturedDaemon>[0], "reason" | "keepTerminals">,
    };
  }

  it("stops a pre-IPC daemon at its advertised address during a version upgrade", async () => {
    const calls: string[][] = [];
    const harness = stopHarness(async (args) => {
      calls.push(args);
      return { action: "shutdown_requested" };
    });
    delete harness.input.instance.ownerEndpoint;
    await stopCapturedDaemon({
      ...harness.input,
      reason: "version_mismatch",
      keepTerminals: false,
    });
    expect(calls).toEqual([["daemon", "stop", "--host", "127.0.0.1:6799", "--json"]]);
  });

  it("asks the daemon to keep its terminals on an app update", async () => {
    const calls: string[][] = [];
    const harness = stopHarness(async (args) => {
      calls.push(args);
      return { action: "shutdown_requested" };
    });

    await stopCapturedDaemon({ ...harness.input, reason: "app_update", keepTerminals: true });

    expect(harness.stops).toEqual([{ keepTerminals: true }]);
    expect(calls).toEqual([
      [
        "daemon",
        "stop",
        "--host",
        "/run/user/1000/paseo/owner-0123456789abcdef.sock",
        "--keep-terminals",
        "--json",
      ],
    ]);
  });

  it("stops a daemon without the capability with its terminals closed, and says so", async () => {
    const calls: string[][] = [];
    const harness = stopHarness(async (args) => {
      calls.push(args);
      if (args.includes("--keep-terminals")) {
        throw new ExternalCliCommandError("refused", {
          code: "TERMINALS_KEEP_UNSUPPORTED",
          version: "0.11.0",
        });
      }
      return { action: "shutdown_requested" };
    });

    await stopCapturedDaemon({ ...harness.input, reason: "app_update", keepTerminals: true });

    expect(harness.stops).toEqual([{ keepTerminals: true }, { keepTerminals: false }]);
    expect(calls[1]).toEqual([
      "daemon",
      "stop",
      "--host",
      "/run/user/1000/paseo/owner-0123456789abcdef.sock",
      "--json",
    ]);
    expect(harness.logged).toContain(
      "daemon v0.11.0 cannot keep terminals; stopping it and closing them",
    );
  });

  it("does not retry a keep stop that failed for another reason", async () => {
    const harness = stopHarness(async () => {
      throw new ExternalCliCommandError("unreachable", { code: "DAEMON_UNREACHABLE" });
    });

    await expect(
      stopCapturedDaemon({ ...harness.input, reason: "app_update", keepTerminals: true }),
    ).rejects.toThrow("unreachable");
    expect(harness.stops).toEqual([{ keepTerminals: true }]);
  });

  it("scopes attachment writes and garbage collection by sender webContentsId", async () => {
    const originalPaseoHome = process.env.PASEO_HOME;
    const tempHome = mkdtempSync(path.join(tmpdir(), "paseo-daemon-attachments-"));
    process.env.PASEO_HOME = tempHome;
    try {
      const attachments = createDesktopAttachmentManager();
      attachments.registerWindow(10);
      attachments.registerWindow(20);
      const handlers = createDaemonCommandHandlers({ attachments });

      const written = (await handlers.write_attachment_bytes(
        { attachmentId: "att_win10", bytes: new Uint8Array([1, 2, 3]), extension: ".png" },
        { senderWebContentsId: 10 },
      )) as { path: string };
      await handlers.garbage_collect_attachment_files(
        { referencedIds: ["att_win10"] },
        { senderWebContentsId: 10 },
      );

      // Window 20 sweeps with no references; window 10's file must remain readable.
      await expect(
        handlers.garbage_collect_attachment_files(
          { referencedIds: [] },
          { senderWebContentsId: 20 },
        ),
      ).resolves.toBe(0);
      await expect(
        handlers.read_file_base64({ path: written.path }, { senderWebContentsId: 10 }),
      ).resolves.toBe(Buffer.from([1, 2, 3]).toString("base64"));
    } finally {
      if (originalPaseoHome === undefined) {
        delete process.env.PASEO_HOME;
      } else {
        process.env.PASEO_HOME = originalPaseoHome;
      }
      rmSync(tempHome, { recursive: true, force: true });
    }
  });
});
