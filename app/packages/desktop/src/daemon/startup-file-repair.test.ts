import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readDaemonInstance } from "@getpaseo/server/daemon-control";
import { desktopDaemonListen } from "@getpaseo/server/desktop-daemon-listen";
import { loadPersistedConfig } from "@getpaseo/server/supervisor-runtime";
import {
  checkStartupFileOwnership,
  probeStartupEndpoint,
  repairStartupFiles,
  type StartupOwnershipCheck,
} from "./startup-file-repair";

/** The confirmed Main PC damage: a lock file written as null bytes. */
const NULL_FILLED = Buffer.alloc(96);
const CORRUPT_BYTES = Buffer.from("{ not a lock", "utf8");
const isWindows = process.platform === "win32";

function ownership(overrides: Partial<StartupOwnershipCheck> = {}): StartupOwnershipCheck {
  return {
    evidence: "none",
    reason: null,
    pid: null,
    lockUnreadable: true,
    probes: [],
    ...overrides,
  };
}

function idleOwnership(overrides: Partial<StartupOwnershipCheck> = {}): StartupOwnershipCheck {
  return ownership({ lockUnreadable: true, ...overrides });
}

function liveLock(overrides: Record<string, unknown> = {}) {
  return {
    pid: process.pid,
    startedAt: new Date().toISOString(),
    hostname: hostname(),
    uid: 0,
    listen: null,
    ...overrides,
  };
}

async function listenOnRandomPort(): Promise<{ server: Server; port: number }> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ serverId: "srv_fixture", version: "0.1.8" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No loopback port was assigned.");
  return { server, port: address.port };
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

describe("startup file repair", () => {
  let root: string;
  let home: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "amble-startup-repair-"));
    home = path.join(root, "home");
    mkdirSync(home);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function lockPath(): string {
    return path.join(home, "lyre.pid");
  }

  function writeLock(bytes: Buffer): void {
    writeFileSync(lockPath(), bytes);
  }

  it("repairs the confirmed null-filled lock, keeps its bytes as a backup and leaves the rest of the home alone", async () => {
    mkdirSync(path.join(home, "agents"));
    const profileFiles: Record<string, Buffer> = {
      "config.json": Buffer.from('{"version":1}\n'),
      "server-id": Buffer.from("srv_existing\n"),
      "local-credential": Buffer.from("a".repeat(43) + "\n"),
      "pairings.json": Buffer.from('[{"device":"phone"}]\n'),
      [path.join("agents", "one.json")]: Buffer.from('{"id":"one"}\n'),
    };
    for (const [name, bytes] of Object.entries(profileFiles)) {
      writeFileSync(path.join(home, name), bytes);
    }
    writeLock(NULL_FILLED);
    const before = Object.fromEntries(
      Object.keys(profileFiles).map((name) => [name, statSync(path.join(home, name)).mtimeMs]),
    );
    // The daemon's own reader is what the startup failure comes from.
    await expect(readDaemonInstance(home)).rejects.toMatchObject({
      code: "DAEMON_STATE_READ_FAILED",
    });

    const result = await repairStartupFiles(home);

    expect(result.code).toBe("REPAIRED");
    expect(result.file).toBe(lockPath());
    expect(result.sizeBytes).toBe(NULL_FILLED.length);
    expect(result.corruption).toBe("unparseable-json");
    expect(result.error).toContain("null bytes");
    expect(result.backupPath).toMatch(
      new RegExp(`^${lockPath().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.corrupt-.*\\.bak$`),
    );
    expect(readFileSync(result.backupPath ?? "").equals(NULL_FILLED)).toBe(true);
    expect(existsSync(lockPath())).toBe(false);
    for (const [name, bytes] of Object.entries(profileFiles)) {
      const file = path.join(home, name);
      expect(readFileSync(file).equals(bytes), name).toBe(true);
      expect(statSync(file).mtimeMs, name).toBe(before[name]);
    }
  });

  it("repairs malformed JSON that has no null bytes and names the damage without quoting it", async () => {
    writeLock(CORRUPT_BYTES);

    const result = await repairStartupFiles(home);

    expect(result).toMatchObject({ code: "REPAIRED", corruption: "unparseable-json" });
    expect(result.error).toBe("startup file is not JSON");
    expect(result.error).not.toContain("{ not a lock");
    expect(readFileSync(result.backupPath ?? "").equals(CORRUPT_BYTES)).toBe(true);
  });

  it("repairs JSON that is not a daemon lock", async () => {
    const bytes = Buffer.from('{"daemon":true}', "utf8");
    writeLock(bytes);
    await expect(readDaemonInstance(home)).rejects.toMatchObject({
      code: "DAEMON_STATE_READ_FAILED",
    });

    const result = await repairStartupFiles(home);

    expect(result).toMatchObject({ code: "REPAIRED", corruption: "invalid-lock-shape" });
    expect(result.error).toBe("startup file is JSON but not a daemon lock");
    expect(readFileSync(result.backupPath ?? "").equals(bytes)).toBe(true);
  });

  it("repairs the legacy lock when this home has no Amble lock", async () => {
    const legacyPath = path.join(home, "paseo.pid");
    writeFileSync(legacyPath, NULL_FILLED);

    const result = await repairStartupFiles(home);

    expect(result.code).toBe("REPAIRED");
    expect(result.file).toBe(legacyPath);
    expect(result.backupPath).toMatch(/paseo\.pid\.corrupt-.*\.bak$/);
    expect(existsSync(legacyPath)).toBe(false);
  });

  it("repairs the Amble lock and leaves a legacy lock in place", async () => {
    const legacyPath = path.join(home, "paseo.pid");
    const legacyBytes = Buffer.from(JSON.stringify(liveLock()), "utf8");
    writeFileSync(legacyPath, legacyBytes);
    writeLock(NULL_FILLED);

    const result = await repairStartupFiles(home);

    expect(result).toMatchObject({ code: "REPAIRED", file: lockPath() });
    expect(readFileSync(legacyPath).equals(legacyBytes)).toBe(true);
  });

  it("leaves a lock that names this live process untouched", async () => {
    const bytes = Buffer.from(JSON.stringify(liveLock()), "utf8");
    writeLock(bytes);

    const result = await repairStartupFiles(home);

    expect(result.code).toBe("NOT_NEEDED_VALID");
    expect(result.ownership).toMatchObject({
      evidence: "owner-running",
      reason: "lock-owner",
      pid: process.pid,
      lockUnreadable: false,
    });
    expect(result.backupPath).toBeNull();
    expect(readFileSync(lockPath()).equals(bytes)).toBe(true);
  });

  it("leaves a stale lock whose owner exited for the daemon to clear", async () => {
    const exited = spawnSync(process.execPath, ["-e", ""]);
    const bytes = Buffer.from(JSON.stringify(liveLock({ pid: exited.pid as number })), "utf8");
    writeLock(bytes);
    expect(await readDaemonInstance(home)).toBeNull();

    const result = await repairStartupFiles(home);

    expect(result.code).toBe("NOT_NEEDED_VALID");
    expect(result.ownership).toMatchObject({ evidence: "none", lockUnreadable: false });
    expect(readFileSync(lockPath()).equals(bytes)).toBe(true);
  });

  it("reports an empty lock and a missing lock as needing no repair", async () => {
    writeLock(Buffer.alloc(0));
    const empty = await repairStartupFiles(home);
    expect(empty).toMatchObject({ code: "NOT_NEEDED_EMPTY", sizeBytes: 0 });
    expect(existsSync(lockPath())).toBe(true);

    rmSync(lockPath());
    const missing = await repairStartupFiles(home);
    expect(missing).toMatchObject({ code: "NOT_NEEDED_NO_FILE", sizeBytes: null });
  });

  it("refuses to repair while this home's configured endpoint answers, then repairs once it stops", async () => {
    const { server, port } = await listenOnRandomPort();
    try {
      writeFileSync(
        path.join(home, "config.json"),
        `${JSON.stringify({ version: 1, daemon: { listen: `127.0.0.1:${port}` } })}\n`,
      );
      writeLock(NULL_FILLED);

      const blocked = await repairStartupFiles(home);

      expect(blocked.code).toBe("BLOCKED_OWNER_RUNNING");
      expect(blocked.ownership).toMatchObject({
        evidence: "owner-running",
        reason: "configured-listen",
        lockUnreadable: true,
      });
      expect(blocked.ownership.probes).toContainEqual({
        listen: `127.0.0.1:${port}`,
        state: "serving",
      });
      expect(blocked.backupPath).toBeNull();
      expect(existsSync(lockPath())).toBe(true);
    } finally {
      await closeServer(server);
    }

    const repaired = await repairStartupFiles(home);

    expect(repaired.code).toBe("REPAIRED");
    expect(existsSync(lockPath())).toBe(false);
  });

  it("refuses to repair when ownership evidence is inconclusive and leaves the file in place", async () => {
    writeLock(NULL_FILLED);

    const result = await repairStartupFiles(home, {
      probeOwnership: async () =>
        idleOwnership({
          evidence: "unknown",
          reason: "probe-error",
          probes: [{ listen: "127.0.0.1:6799", state: "unknown" }],
        }),
    });

    expect(result.code).toBe("BLOCKED_OWNER_UNVERIFIED");
    expect(result.backupPath).toBeNull();
    expect(readFileSync(lockPath()).equals(NULL_FILLED)).toBe(true);
  });

  it("never repairs a file that is not a startup file, however broken it is", async () => {
    const configPath = path.join(home, "config.json");
    writeFileSync(configPath, CORRUPT_BYTES);

    const result = await repairStartupFiles(home, { resolveStartupFile: () => configPath });

    expect(result).toMatchObject({ code: "BLOCKED_UNSUPPORTED_FILE", file: configPath });
    expect(result.backupPath).toBeNull();
    expect(readFileSync(configPath).equals(CORRUPT_BYTES)).toBe(true);
  });

  it("aborts without moving anything when the file changed between diagnosis and the move", async () => {
    writeLock(NULL_FILLED);
    const replacement = Buffer.from('{"daemon":"replaced"}', "utf8");

    const result = await repairStartupFiles(home, {
      probeOwnership: async () => {
        writeLock(replacement);
        return idleOwnership();
      },
    });

    expect(result.code).toBe("BLOCKED_FILE_CHANGED");
    expect(result.backupPath).toBeNull();
    expect(readFileSync(lockPath()).equals(replacement)).toBe(true);
    expect(
      existsSync(`${lockPath()}.corrupt-2026-10-18T00-00-00-000Z.bak`),
      "no backup was created",
    ).toBe(false);
  });

  it("aborts when another process removed the file before the move", async () => {
    writeLock(NULL_FILLED);

    const result = await repairStartupFiles(home, {
      probeOwnership: async () => {
        rmSync(lockPath());
        return idleOwnership();
      },
    });

    expect(result.code).toBe("BLOCKED_FILE_CHANGED");
    expect(result.backupPath).toBeNull();
    expect(existsSync(lockPath())).toBe(false);
  });

  it("reports a replacement failure instead of claiming the file was repaired", async () => {
    writeLock(NULL_FILLED);
    const now = new Date("2026-10-18T12:00:00.000Z");
    const stamp = now.toISOString().replace(/[:.]/g, "-");
    // Every backup name this run can choose is already taken.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const suffix = attempt === 0 ? "" : `-${attempt + 1}`;
      mkdirSync(`${lockPath()}.corrupt-${stamp}${suffix}.bak`);
    }

    const result = await repairStartupFiles(home, {
      probeOwnership: async () => idleOwnership(),
      now: () => now,
    });

    expect(result.code).toBe("FAILED_REPLACE");
    expect(result.error).toContain("EEXIST");
    expect(result.backupPath).toBeNull();
    expect(readFileSync(lockPath()).equals(NULL_FILLED)).toBe(true);
  });

  it("shares one run between concurrent callers of the same home", async () => {
    writeLock(NULL_FILLED);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let probes = 0;
    const probeOwnership = async () => {
      probes += 1;
      await gate;
      return idleOwnership();
    };

    const first = repairStartupFiles(home, { probeOwnership });
    const second = repairStartupFiles(home, { probeOwnership });
    release();
    const [a, b] = await Promise.all([first, second]);

    expect(probes).toBe(1);
    expect(a.code).toBe("REPAIRED");
    expect(b).toBe(a);
    expect(readFileSync(a.backupPath ?? "").equals(NULL_FILLED)).toBe(true);
  });

  it.skipIf(isWindows)(
    "reports an unreadable file when its permissions deny the read",
    async () => {
      writeLock(NULL_FILLED);
      chmodSync(lockPath(), 0o000);
      try {
        const result = await repairStartupFiles(home, {
          probeOwnership: async () => idleOwnership(),
        });

        expect(result.code).toBe("FAILED_READ");
        expect(result.error).toContain("EACCES");
        expect(existsSync(lockPath())).toBe(true);
      } finally {
        chmodSync(lockPath(), 0o600);
      }
    },
  );

  it.skipIf(isWindows)("reports a replace failure when the home denies the move", async () => {
    writeLock(NULL_FILLED);
    chmodSync(home, 0o500);
    try {
      const result = await repairStartupFiles(home, {
        probeOwnership: async () => idleOwnership(),
      });

      expect(result.code).toBe("FAILED_REPLACE");
      expect(result.backupPath).toBeNull();
      expect(readFileSync(lockPath()).equals(NULL_FILLED)).toBe(true);
    } finally {
      chmodSync(home, 0o700);
    }
  });

  it("refuses to repair while a start is already in flight for this home", async () => {
    writeLock(NULL_FILLED);
    const probeOwnership = vi.fn(async () => idleOwnership());

    const result = await repairStartupFiles(home, {
      probeOwnership,
      isStartInFlight: (target) => target === home,
    });

    expect(result.code).toBe("BLOCKED_START_IN_FLIGHT");
    expect(probeOwnership).not.toHaveBeenCalled();
    expect(readFileSync(lockPath()).equals(NULL_FILLED)).toBe(true);
  });

  it("refuses an oversized startup file without reading it", async () => {
    writeFileSync(lockPath(), Buffer.alloc(16 * 1024 * 1024 + 1));

    const result = await repairStartupFiles(home, {
      probeOwnership: async () => idleOwnership(),
    });

    expect(result).toMatchObject({
      code: "BLOCKED_UNSUPPORTED_FILE",
      sizeBytes: 16 * 1024 * 1024 + 1,
    });
    expect(result.error).toBe("LYRE_STARTUP_FILE_OVERSIZED: The file is too large to check.");
    expect(existsSync(lockPath())).toBe(true);
  });

  it("reads the same config file the daemon initializes, and its derived endpoint", async () => {
    // Drift guard: the repair reads `config.json` for an endpoint hint, and the
    // daemon's own loader decides that name and the default desktop endpoint.
    const config = loadPersistedConfig(home, undefined, { desktopManaged: true });

    expect(existsSync(path.join(home, "config.json"))).toBe(true);
    expect(config.daemon?.listen).toBe(desktopDaemonListen(home));
  });

  it("probes endpoints: an answering server is serving, a missing socket is idle, a foreign address is unknown", async () => {
    const { server, port } = await listenOnRandomPort();
    try {
      expect(await probeStartupEndpoint(`127.0.0.1:${port}`)).toBe("serving");
    } finally {
      await closeServer(server);
    }
    // A closed port is never "serving". Whether it answers as idle or inconclusive
    // depends on the OS's teardown of the just-closed listener, and both block no one.
    expect(await probeStartupEndpoint(`127.0.0.1:${port}`)).not.toBe("serving");
    const missingSocket = isWindows
      ? "\\\\.\\pipe\\amble-startup-repair-missing-fixture"
      : path.join(root, "missing.sock");
    expect(await probeStartupEndpoint(missingSocket)).toBe("idle");
    expect(await probeStartupEndpoint("example.com:80")).toBe("unknown");
    expect(await probeStartupEndpoint("not a listen address")).toBe("unknown");
  });

  it("reports the live lock identity as owner evidence before probing endpoints", async () => {
    writeLock(Buffer.from(JSON.stringify(liveLock({ listen: "127.0.0.1:6799" })), "utf8"));

    const check = await checkStartupFileOwnership(home);

    expect(check).toMatchObject({
      evidence: "owner-running",
      reason: "lock-owner",
      pid: process.pid,
      lockUnreadable: false,
    });
    expect(check.probes).toEqual([]);
  });

  it("treats an unreadable lock as damage, not as proof that nothing is running", async () => {
    writeLock(NULL_FILLED);

    const check = await checkStartupFileOwnership(home);

    expect(check.lockUnreadable).toBe(true);
    expect(check.evidence).toBe("none");
    expect(check.probes.length).toBeGreaterThan(0);
  });
});
