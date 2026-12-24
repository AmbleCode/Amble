// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { existsSync } from "node:fs";
import { open, readFile, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import {
  acquirePidLock,
  getPidLockInfo,
  isLocked,
  PidLockError,
  refreshPidLock,
  releasePidLock,
  updatePidLock,
} from "./pid-lock.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

describe("pid-lock ownership", () => {
  test("writes and releases lock for explicit owner pid", async () => {
    const parent = await createTempDir("amble-pid-lock-owner-", { cleanup: "manual" });
    const ambleHome = join(parent, "home");
    const ownerPid = process.pid + 10_000;

    try {
      await (
        acquirePidLock as unknown as (
          home: string,
          sockPath: string | null,
          options: { ownerPid: number },
        ) => Promise<void>
      )(ambleHome, null, { ownerPid });

      if (process.platform !== "win32") {
        expect((await stat(ambleHome)).mode & 0o777).toBe(0o700);
      }
      const lock = await getPidLockInfo(ambleHome);
      expect(lock?.pid).toBe(ownerPid);
      expect(lock?.listen).toBeNull();
      expect(lock?.ownerEndpoint).toBeUndefined();
      expect(lock?.heartbeat).toBe(true);

      await updatePidLock(
        ambleHome,
        {
          listen: "127.0.0.1:6767",
          serverId: "srv_test",
          ownerEndpoint: "/run/user/1000/amble/owner-1234567890abcdef.sock",
        },
        { ownerPid },
      );

      const updatedLock = await getPidLockInfo(ambleHome);
      expect(updatedLock?.listen).toBe("127.0.0.1:6767");
      expect(updatedLock?.ownerEndpoint).toBe("/run/user/1000/amble/owner-1234567890abcdef.sock");

      // Degraded worker without ownerEndpoint clears the previous ownerEndpoint.
      await updatePidLock(
        ambleHome,
        { listen: "127.0.0.1:6767", serverId: "srv_test" },
        { ownerPid },
      );
      const degradedLock = await getPidLockInfo(ambleHome);
      expect(degradedLock?.listen).toBe("127.0.0.1:6767");
      expect(degradedLock?.ownerEndpoint).toBeUndefined();

      // Worker exit clears both listen and ownerEndpoint.
      await updatePidLock(
        ambleHome,
        { listen: null, serverId: null, ownerEndpoint: undefined },
        { ownerPid },
      );
      const clearedLock = await getPidLockInfo(ambleHome);
      expect(clearedLock?.listen).toBeNull();
      expect(clearedLock?.ownerEndpoint).toBeUndefined();

      await (
        releasePidLock as unknown as (home: string, options: { ownerPid: number }) => Promise<void>
      )(ambleHome, { ownerPid: ownerPid + 1 });
      const lockAfterWrongOwnerRelease = await getPidLockInfo(ambleHome);
      expect(lockAfterWrongOwnerRelease?.pid).toBe(ownerPid);

      await (
        releasePidLock as unknown as (home: string, options: { ownerPid: number }) => Promise<void>
      )(ambleHome, { ownerPid });
      const lockAfterOwnerRelease = await getPidLockInfo(ambleHome);
      expect(lockAfterOwnerRelease).toBeNull();
    } finally {
      await removeTempDir(parent);
    }
  });

  test("keeps a stale heartbeat lock when the recorded pid is alive without a reachability check", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-stale-heartbeat-", { cleanup: "manual" });
    const replacementOwnerPid = process.pid + 10_000;

    try {
      const pidPath = join(ambleHome, "amble.pid");
      await writeFile(
        pidPath,
        JSON.stringify({
          pid: process.pid,
          startedAt: new Date().toISOString(),
          hostname: "old-host",
          uid: process.getuid?.() ?? 0,
          listen: "127.0.0.1:6767",
          desktopManaged: true,
          heartbeat: true,
        }),
      );
      const staleTime = new Date(Date.now() - 10 * 60_000);
      await utimes(pidPath, staleTime, staleTime);

      await expect(isLocked(ambleHome)).resolves.toMatchObject({ locked: true });
      await expect(
        acquirePidLock(ambleHome, null, { ownerPid: replacementOwnerPid }),
      ).rejects.toThrow("Another Amble daemon is already running");

      const lock = await getPidLockInfo(ambleHome);
      expect(lock?.pid).toBe(process.pid);
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("preserves a stale live desktop heartbeat lock", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-stale-desktop-heartbeat-", {
      cleanup: "manual",
    });
    const replacementOwnerPid = process.pid + 10_000;

    try {
      const pidPath = join(ambleHome, "amble.pid");
      await writeFile(
        pidPath,
        JSON.stringify({
          pid: process.pid,
          startedAt: new Date().toISOString(),
          hostname: "old-host",
          uid: process.getuid?.() ?? 0,
          listen: "127.0.0.1:6767",
          desktopManaged: true,
          heartbeat: true,
        }),
      );
      const staleTime = new Date(Date.now() - 10 * 60_000);
      await utimes(pidPath, staleTime, staleTime);

      await expect(
        acquirePidLock(ambleHome, null, { ownerPid: replacementOwnerPid }),
      ).rejects.toThrow("Another Amble daemon is already running");

      const lock = await getPidLockInfo(ambleHome);
      expect(lock?.pid).toBe(process.pid);
      expect(lock?.listen).toBe("127.0.0.1:6767");
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("keeps a stale live lock written by a pre-heartbeat daemon", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-legacy-live-", { cleanup: "manual" });
    const pidPath = join(ambleHome, "amble.pid");

    try {
      await writeFile(
        pidPath,
        JSON.stringify({
          pid: process.pid,
          startedAt: new Date().toISOString(),
          hostname: "old-host",
          uid: process.getuid?.() ?? 0,
          listen: "127.0.0.1:6767",
          desktopManaged: true,
        }),
      );
      const staleTime = new Date(Date.now() - 10 * 60_000);
      await utimes(pidPath, staleTime, staleTime);

      await expect(
        acquirePidLock(ambleHome, null, { ownerPid: process.pid + 10_000 }),
      ).rejects.toThrow("Another Amble daemon is already running");

      const lock = await getPidLockInfo(ambleHome);
      expect(lock?.pid).toBe(process.pid);
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("preserves a stale live legacy desktop lock", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-legacy-desktop-", { cleanup: "manual" });
    const replacementOwnerPid = process.pid + 10_000;
    const pidPath = join(ambleHome, "amble.pid");

    try {
      await writeFile(
        pidPath,
        JSON.stringify({
          pid: process.pid,
          startedAt: new Date().toISOString(),
          hostname: "old-host",
          uid: process.getuid?.() ?? 0,
          listen: "127.0.0.1:6767",
          desktopManaged: true,
        }),
      );
      const staleTime = new Date(Date.now() - 10 * 60_000);
      await utimes(pidPath, staleTime, staleTime);

      await expect(
        acquirePidLock(ambleHome, null, { ownerPid: replacementOwnerPid }),
      ).rejects.toThrow("Another Amble daemon is already running");

      const lock = await getPidLockInfo(ambleHome);
      expect(lock?.pid).toBe(process.pid);
      expect(lock?.heartbeat).toBeUndefined();
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("rejects a heartbeat refresh after another supervisor takes ownership", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-refresh-owner-", { cleanup: "manual" });

    try {
      await acquirePidLock(ambleHome, null, { ownerPid: process.pid + 10_000 });

      await expect(refreshPidLock(ambleHome, { ownerPid: process.pid })).rejects.toBeInstanceOf(
        PidLockError,
      );
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("retries a heartbeat refresh while its owner is rewriting the lock", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-refresh-rewrite-", { cleanup: "manual" });
    const pidPath = join(ambleHome, "amble.pid");

    try {
      await acquirePidLock(ambleHome, null, { ownerPid: process.pid });
      const lock = await getPidLockInfo(ambleHome);
      expect(lock).not.toBeNull();

      const rewriteHandle = await open(pidPath, "r+");
      await rewriteHandle.truncate(0);

      const refresh = refreshPidLock(ambleHome, { ownerPid: process.pid });
      await new Promise((resolve) => setTimeout(resolve, 250));
      await rewriteHandle.writeFile(JSON.stringify(lock));
      await rewriteHandle.close();

      await expect(refresh).resolves.toBeUndefined();
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("keeps a fresh lock when the recorded pid is alive", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-fresh-heartbeat-", { cleanup: "manual" });

    try {
      await writeFile(
        join(ambleHome, "amble.pid"),
        JSON.stringify({
          pid: process.pid,
          startedAt: new Date().toISOString(),
          hostname: "current-host",
          uid: process.getuid?.() ?? 0,
          listen: "127.0.0.1:6767",
          desktopManaged: true,
          heartbeat: true,
        }),
      );

      await expect(
        acquirePidLock(ambleHome, null, { ownerPid: process.pid + 10_000 }),
      ).rejects.toThrow("Another Amble daemon is already running");

      const lock = await getPidLockInfo(ambleHome);
      expect(lock?.pid).toBe(process.pid);
      expect(lock?.listen).toBe("127.0.0.1:6767");
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("honors a legacy amble.pid and keeps writing there", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-legacy-", { cleanup: "manual" });
    const ownerPid = process.pid + 10_000;

    try {
      const legacyPath = join(ambleHome, "amble.pid");
      const writeLegacyLock = async (pid: number) => {
        await writeFile(
          legacyPath,
          JSON.stringify({
            pid,
            startedAt: new Date().toISOString(),
            hostname: "old-host",
            uid: process.getuid?.() ?? 0,
            listen: null,
            heartbeat: true,
          }),
        );
        const staleTime = new Date(Date.now() - 10 * 60_000);
        await utimes(legacyPath, staleTime, staleTime);
      };

      await writeLegacyLock(process.pid);
      await expect(acquirePidLock(ambleHome, null, { ownerPid })).rejects.toThrow(
        "Another Amble daemon is already running",
      );

      await writeLegacyLock(process.pid + 20_000);
      await acquirePidLock(ambleHome, null, { ownerPid });

      const lock = await getPidLockInfo(ambleHome);
      expect(lock?.pid).toBe(ownerPid);
      expect(existsSync(join(ambleHome, "amble.pid"))).toBe(false);
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("honors an amble.pid lock", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-amble-", { cleanup: "manual" });
    try {
      await writeFile(
        join(ambleHome, "amble.pid"),
        JSON.stringify({
          pid: process.pid,
          startedAt: new Date().toISOString(),
          hostname: "h",
          uid: process.getuid?.() ?? 0,
          listen: null,
          heartbeat: true,
        }),
      );
      await expect(
        acquirePidLock(ambleHome, null, { ownerPid: process.pid + 10_000 }),
      ).rejects.toThrow("Another Amble daemon is already running");
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("starts over an empty lock file left by a supervisor killed before writing it", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-empty-", { cleanup: "manual" });
    const ownerPid = process.pid + 10_000;

    try {
      await writeFile(join(ambleHome, "amble.pid"), "");

      await expect(getPidLockInfo(ambleHome)).resolves.toBeNull();
      await acquirePidLock(ambleHome, null, { ownerPid });

      const lock = await getPidLockInfo(ambleHome);
      expect(lock?.pid).toBe(ownerPid);
    } finally {
      await removeTempDir(ambleHome);
    }
  });

  test("keeps a lock file whose contents cannot be read as a lock", async () => {
    const ambleHome = await createTempDir("amble-pid-lock-unparseable-", { cleanup: "manual" });
    const pidPath = join(ambleHome, "amble.pid");

    try {
      await writeFile(pidPath, JSON.stringify({ pid: "unknown" }));

      await expect(
        acquirePidLock(ambleHome, null, { ownerPid: process.pid + 10_000 }),
      ).rejects.toThrow("Cannot read daemon state");

      await expect(readFile(pidPath, "utf-8")).resolves.toBe(JSON.stringify({ pid: "unknown" }));
    } finally {
      await removeTempDir(ambleHome);
    }
  });
});
