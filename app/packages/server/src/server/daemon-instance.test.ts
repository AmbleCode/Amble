// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { chmodSync, existsSync, realpathSync, writeFileSync } from "node:fs";
import { mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import os, { tmpdir, uptime } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  readDaemonInstance,
  startDaemonInstance,
  stopDaemonInstance,
  waitForDaemonInstanceExit,
} from "./daemon-instance.js";
import { acquirePidLock, getPidLockInfo, isLocked, type PidLockInfo } from "./pid-lock.js";
import { publishWorkerOwnerEndpoint } from "./worker-owner-endpoint.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";
import { writeTerminalWorkerRecord } from "../terminal/terminal-worker-record.js";

// A process cannot have started before the machine booted, so a lock stamped
// before this boot names a PID that some unrelated process now holds.
function bootedAt(): number {
  return Date.now() - uptime() * 1000;
}

async function writeLock(paseoHome: string, lock: PidLockInfo): Promise<void> {
  await writeFile(join(paseoHome, "paseo.pid"), JSON.stringify(lock));
}

function lockFor(pid: number, startedAt: Date): PidLockInfo {
  return {
    pid,
    startedAt: startedAt.toISOString(),
    hostname: "old-host",
    uid: process.getuid?.() ?? 0,
    listen: "127.0.0.1:6767",
    desktopManaged: true,
    heartbeat: true,
  };
}

function spawnBystander(): ChildProcess {
  return spawn(process.execPath, ["-e", `process.on("message", () => process.send("alive"))`], {
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
}

// An answer to a later message rules out a signal that was sent but not yet delivered.
async function pingBystander(child: ChildProcess): Promise<unknown> {
  const answer = Promise.race([once(child, "message"), once(child, "exit")]);
  child.send("ping");
  return (await answer)[0];
}

describe("daemon instance identity across a reboot", () => {
  let paseoHome: string;
  let bystander: ChildProcess | undefined;

  beforeEach(async () => {
    paseoHome = await createTempDir("paseo-daemon-instance-", { cleanup: "manual" });
  });

  afterEach(async () => {
    bystander?.kill("SIGKILL");
    bystander = undefined;
    await removeTempDir(paseoHome);
  });

  test("a lock stamped before this boot has no running owner", async () => {
    await writeLock(paseoHome, lockFor(process.pid, new Date(bootedAt() - 60 * 60_000)));

    expect(await readDaemonInstance(paseoHome)).toBeNull();
    expect(await isLocked(paseoHome)).toMatchObject({ locked: false });
  });

  test("a supervisor started during this boot still holds the lock", async () => {
    await writeLock(paseoHome, lockFor(process.pid, new Date()));

    expect(await readDaemonInstance(paseoHome)).toMatchObject({ pid: process.pid });
    expect(await isLocked(paseoHome)).toMatchObject({ locked: true });
  });

  test("a new supervisor takes over a lock stamped before this boot", async () => {
    await writeLock(paseoHome, lockFor(process.pid, new Date(bootedAt() - 60 * 60_000)));

    await acquirePidLock(paseoHome, null, { ownerPid: process.pid + 10_000 });

    expect(await getPidLockInfo(paseoHome)).toMatchObject({ pid: process.pid + 10_000 });
  });

  test("stopping a lock stamped before this boot leaves the process holding that pid alone", async () => {
    bystander = spawnBystander();
    const bystanderPid = bystander.pid;
    if (bystanderPid === undefined) throw new Error("bystander process did not start");

    await writeLock(paseoHome, lockFor(bystanderPid, new Date(bootedAt() - 60 * 60_000)));

    expect(await stopDaemonInstance(paseoHome)).toMatchObject({ action: "not_running" });

    expect(await pingBystander(bystander)).toBe("alive");
    await expect(readFile(join(paseoHome, "paseo.pid"), "utf-8")).rejects.toThrow(/ENOENT/);
  });
});

// Codex's macOS sandbox denies the boot time, and Node then throws from `uptime()`.
describe("daemon instance identity when the system hides its boot time", () => {
  let paseoHome: string;
  let bystander: ChildProcess | undefined;
  const readableUptime = os.uptime;

  beforeEach(async () => {
    paseoHome = await mkdtemp(join(tmpdir(), "paseo-daemon-instance-hidden-boot-"));
    setUptime(() => {
      throw uptimeError("EPERM");
    });
  });

  afterEach(async () => {
    setUptime(readableUptime);
    bystander?.kill("SIGKILL");
    bystander = undefined;
    await rm(paseoHome, { recursive: true, force: true });
  });

  // Node names the refused call in the message and keeps the system's own code in `info`.
  function uptimeError(code: string): Error {
    return Object.assign(new Error(`A system error occurred: uv_uptime returned ${code}`), {
      code: "ERR_SYSTEM_ERROR",
      info: { code, syscall: "uv_uptime" },
    });
  }

  function setUptime(read: typeof readableUptime): void {
    Object.assign(os, { uptime: read });
    syncBuiltinESMExports();
  }

  test("a lock whose pid is alive has a running owner", async () => {
    await writeLock(paseoHome, lockFor(process.pid, new Date()));

    expect(await readDaemonInstance(paseoHome)).toMatchObject({ pid: process.pid });
    expect(await isLocked(paseoHome)).toMatchObject({ locked: true });
  });

  test("a lock whose pid is gone has no running owner", async () => {
    const exited = spawn(process.execPath, ["-e", ""], { stdio: "ignore" });
    await once(exited, "exit");
    await writeLock(paseoHome, lockFor(exited.pid!, new Date()));

    expect(await readDaemonInstance(paseoHome)).toBeNull();
    expect(await isLocked(paseoHome)).toMatchObject({ locked: false });
    expect(await stopDaemonInstance(paseoHome)).toMatchObject({ action: "not_running" });
  });

  test("a second supervisor cannot take the lock of a live one", async () => {
    const lock = lockFor(process.pid, new Date());
    await writeLock(paseoHome, lock);

    await expect(
      acquirePidLock(paseoHome, null, { ownerPid: process.pid + 10_000 }),
    ).rejects.toThrow("Another Paseo daemon is already running");

    expect(await getPidLockInfo(paseoHome)).toEqual(lock);
  });

  test("a supervisor does not adopt a lock only because it names the same pid", async () => {
    const lock = lockFor(process.pid, new Date());
    await writeLock(paseoHome, lock);

    await expect(acquirePidLock(paseoHome, null, { ownerPid: process.pid })).rejects.toThrow(
      /Cannot confirm that PID \d+ still owns the daemon lock/,
    );

    expect(await getPidLockInfo(paseoHome)).toEqual(lock);
  });

  test.each([{ force: false }, { force: true }])(
    "stopping with %o signals nothing, since a reboot may have handed the pid on",
    async (options) => {
      bystander = spawnBystander();
      const lock = lockFor(bystander.pid!, new Date());
      await writeLock(paseoHome, lock);

      await expect(stopDaemonInstance(paseoHome, options)).rejects.toMatchObject({
        code: "STOP_OWNER_UNVERIFIED",
      });

      expect(await pingBystander(bystander)).toBe("alive");
      expect(await getPidLockInfo(paseoHome)).toEqual(lock);
    },
  );

  test("stopping signals nothing when the boot time becomes readable halfway", async () => {
    bystander = spawnBystander();
    const upSeconds = 3600;
    const beforeThisBoot = new Date(Date.now() - (upSeconds + 60) * 1000);
    await writeLock(paseoHome, lockFor(bystander.pid!, beforeThisBoot));
    let hidden = true;
    setUptime(() => {
      if (!hidden) return upSeconds;
      hidden = false;
      throw uptimeError("EPERM");
    });

    await expect(stopDaemonInstance(paseoHome)).rejects.toMatchObject({
      code: "STOP_OWNER_UNVERIFIED",
    });

    expect(await pingBystander(bystander)).toBe("alive");
  });

  test("a daemon can still be asked to stop and keep its terminals", async () => {
    const daemon = spawnBystander();
    bystander = daemon;
    await writeLock(paseoHome, lockFor(daemon.pid!, new Date()));

    expect(
      await stopDaemonInstance(paseoHome, {
        keepTerminals: true,
        requestShutdown: async () => void daemon.kill("SIGKILL"),
      }),
    ).toMatchObject({ action: "stopped", usedLifecycleRpc: true });
  });

  test("stopping neither signals nor forgets a terminal worker a daemon left behind", async () => {
    bystander = spawnBystander();
    const recordPath = writeTerminalWorkerRecord(paseoHome, {
      recordId: "left-behind",
      pid: bystander.pid!,
      bootId: null,
      createdAt: new Date().toISOString(),
      protocolVersion: 1,
      paseoVersion: "0.0.0-test",
      socketPath: join(paseoHome, "missing.sock"),
      secret: "not-a-real-secret",
      terminals: [],
    });

    await expect(stopDaemonInstance(paseoHome)).rejects.toMatchObject({
      code: "ERR_SYSTEM_ERROR",
    });

    expect(await pingBystander(bystander)).toBe("alive");
    expect(existsSync(recordPath)).toBe(true);
  });

  test("any other uptime failure still surfaces", async () => {
    setUptime(() => {
      throw uptimeError("EIO");
    });
    await writeLock(paseoHome, lockFor(process.pid, new Date()));

    await expect(readDaemonInstance(paseoHome)).rejects.toThrow("uv_uptime returned EIO");
  });
});

// COMPAT(legacySupervisorOwnerEndpoint): added in v0.22.0, remove after 2027-06-15.
describe("stopping a worker whose supervisor does not publish ownerEndpoint", () => {
  let paseoHome: string;
  let supervisor: ChildProcess | undefined;

  beforeEach(async () => {
    paseoHome = await createTempDir("paseo-daemon-instance-", { cleanup: "manual" });
  });

  afterEach(async () => {
    supervisor?.kill("SIGKILL");
    supervisor = undefined;
    await removeTempDir(paseoHome);
  });

  test("asks for shutdown over the owner endpoint the worker published", async () => {
    supervisor = spawn(process.execPath, ["-e", "setTimeout(() => {}, 120_000)"], {
      stdio: "ignore",
    });
    const supervisorPid = supervisor.pid!;
    await writeLock(paseoHome, { ...lockFor(supervisorPid, new Date()), serverId: "srv_a" });
    const ownerEndpoint = "/run/user/1000/paseo/owner-0123456789abcdef.sock";
    await publishWorkerOwnerEndpoint(paseoHome, {
      ownerEndpoint,
      serverId: "srv_a",
      supervisorPid,
    });

    let requested: string | undefined;
    await stopDaemonInstance(paseoHome, {
      keepTerminals: true,
      requestShutdown: async (instance) => {
        requested = instance.ownerEndpoint ?? instance.listen;
        supervisor?.kill("SIGKILL");
      },
    });

    expect(requested).toBe(ownerEndpoint);
  });

  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "an unreadable worker record does not block a signal stop",
    async () => {
      supervisor = spawn(process.execPath, ["-e", "setTimeout(() => {}, 120_000)"], {
        stdio: "ignore",
      });
      const supervisorPid = supervisor.pid!;
      await writeLock(paseoHome, { ...lockFor(supervisorPid, new Date()), serverId: "srv_a" });
      const recordPath = join(paseoHome, "worker-owner-endpoint.json");
      await writeFile(recordPath, "{}");
      chmodSync(recordPath, 0o000);

      await expect(stopDaemonInstance(paseoHome, { force: true })).resolves.toMatchObject({
        action: "stopped",
        pid: supervisorPid,
      });
    },
  );
});

// Linux keeps a boot's id while a VM is paused for a host sleep, though the VM's wall clock
// runs ahead of its uptime once it resumes. A sleep longer than the time between boot and
// the supervisor's start puts the wall-clock boot instant after the lock's startedAt.
describe.runIf(process.platform === "linux")("daemon instance identity on Linux", () => {
  let paseoHome: string;

  beforeEach(async () => {
    paseoHome = await createTempDir("paseo-daemon-instance-linux-", { cleanup: "manual" });
  });

  afterEach(async () => {
    vi.useRealTimers();
    await removeTempDir(paseoHome);
  });

  test("a supervisor still holds the lock after its paused VM resumes", async () => {
    await acquirePidLock(paseoHome, null, { ownerPid: process.pid });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + uptime() * 1000 + 12 * 60 * 60_000);

    expect(await readDaemonInstance(paseoHome)).toMatchObject({ pid: process.pid });
    expect(await isLocked(paseoHome)).toMatchObject({ locked: true });
    await expect(
      acquirePidLock(paseoHome, null, { ownerPid: process.pid + 10_000 }),
    ).rejects.toThrow("Another Amble daemon is already running");
  });

  test("a lock written during another boot has no running owner", async () => {
    await writeLock(paseoHome, {
      ...lockFor(process.pid, new Date()),
      bootId: "00000000-0000-0000-0000-000000000000",
    });

    expect(await readDaemonInstance(paseoHome)).toBeNull();
    expect(await isLocked(paseoHome)).toMatchObject({ locked: false });
  });
});

describe("wait-only daemon exit confirmation", () => {
  let home: string;
  let child: ChildProcess | undefined;
  beforeEach(async () => {
    home = await createTempDir("amble-daemon-wait-", { cleanup: "manual" });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    child?.kill("SIGKILL");
    child = undefined;
    await removeTempDir(home);
  });
  function capturedChild() {
    child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" });
    if (!child.pid) throw new Error("Missing native process");
    return lockFor(child.pid, new Date());
  }
  test("a timeout leaves the captured live process running and sends no terminating signal", async () => {
    const instance = capturedChild();
    await writeLock(home, instance);
    const signals = vi.spyOn(process, "kill");
    await expect(waitForDaemonInstanceExit(home, { instance, timeoutMs: 0 })).rejects.toMatchObject(
      { code: "STOP_NOT_CONFIRMED" },
    );
    expect(signals.mock.calls.every((call) => call[1] === 0)).toBe(true);
    expect(child?.exitCode).toBeNull();
  });
  test("a replacement is refused without signalling either process", async () => {
    const instance = capturedChild();
    await writeLock(home, { ...instance, startedAt: new Date(Date.now() + 1000).toISOString() });
    const signals = vi.spyOn(process, "kill");
    await expect(waitForDaemonInstanceExit(home, { instance, timeoutMs: 0 })).rejects.toMatchObject(
      { code: "DAEMON_REPLACED" },
    );
    expect(signals).not.toHaveBeenCalled();
    expect(child?.exitCode).toBeNull();
  });
  test("confirms a captured process that already exited and honours cancellation", async () => {
    child = spawn(process.execPath, ["-e", ""], { stdio: "ignore" });
    if (!child.pid) throw new Error("Missing native process");
    const instance = lockFor(child.pid, new Date());
    await writeLock(home, instance);
    if (child.exitCode === null)
      await new Promise<void>((resolve) => child!.once("exit", () => resolve()));
    const signals = vi.spyOn(process, "kill");
    await expect(waitForDaemonInstanceExit(home, { instance })).resolves.toEqual({
      action: "stopped",
      pid: instance.pid,
    });
    expect(signals.mock.calls.every((call) => call[1] === 0)).toBe(true);
    await expect(
      waitForDaemonInstanceExit(home, { instance, signal: AbortSignal.abort() }),
    ).rejects.toThrow();
  });
});

describe("background daemon working directory", () => {
  let paseoHome: string;
  let callerCwd: string;
  const originalCwd = process.cwd();

  beforeEach(async () => {
    paseoHome = await createTempDir("paseo-daemon-cwd-", { cleanup: "manual" });
    callerCwd = await createTempDir("paseo-daemon-caller-", { cleanup: "manual" });
  });

  afterEach(async () => {
    process.chdir(originalCwd);
    await removeTempDir(paseoHome);
    await removeTempDir(callerCwd);
  });

  test("a background daemon starts in the Amble home, not in the directory it was launched from", async () => {
    const reportPath = join(paseoHome, "daemon-cwd.txt");
    const reportCwd = `
      const { writeFileSync } = require("node:fs");
      let cwd;
      try { cwd = require("node:fs").realpathSync.native(process.cwd()); } catch (error) { cwd = "ERROR " + error.code; }
      writeFileSync(${JSON.stringify(reportPath)}, cwd);
    `;
    process.chdir(callerCwd);

    await expect(
      startDaemonInstance({
        home: paseoHome,
        command: process.execPath,
        args: ["-e", reportCwd],
        env: process.env,
        mode: "managed",
        timeoutMs: 10_000,
      }),
    ).rejects.toMatchObject({ code: "DAEMON_START_FAILED" });

    const daemonCwd = await readFile(reportPath, "utf8");
    expect(daemonCwd).not.toBe(realpathSync.native(callerCwd));
    expect(daemonCwd).toBe(realpathSync.native(paseoHome));
  });
});
