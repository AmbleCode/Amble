import { spawn, type ChildProcess } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createTestLogger } from "../../test-utils/test-logger.js";
import { terminateWithTreeKill, type ProcessTerminator } from "../../utils/tree-kill.js";
import {
  createManagedProcessRegistry,
  createSystemManagedProcessTable,
  type ManagedProcessInspection,
  type ManagedProcessSnapshot,
  type ManagedProcessTable,
} from "./managed-processes.js";
import { captureProcessIdentity } from "../../test-utils/capture-process-identity.js";
import { waitForProcessExit } from "../../test-utils/process-probe.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const SERVE = ["serve", "--hostname", "127.0.0.1", "--port", "0"];
const OWNER = { provider: "opencode", kind: "helper-server" };

let home: string;
const fakeServers: number[] = [];

beforeEach(async () => {
  home = await createTempDir("amble-orphan-servers-", { cleanup: "manual" });
});

afterEach(async () => {
  for (const pid of fakeServers.splice(0)) if (isAlive(pid)) process.kill(pid, "SIGKILL");
  await removeTempDir(home);
});

describe("leftover servers behind a launcher", () => {
  const shimLine =
    'C:\\WINDOWS\\system32\\cmd.exe /d /s /c "C:\\npm\\opencode.CMD serve --hostname 127.0.0.1 --port 0"';
  const shim = { pid: 5001, commandLine: shimLine, startedAt: "shim-start" };
  const server = {
    pid: 5002,
    commandLine: '"C:\\npm\\opencode.exe"    serve --hostname 127.0.0.1 --port 0',
    startedAt: "server-start",
  };

  async function recordShimmedServer(table: FakeTable) {
    const registry = registryFor(table);
    const record = await registry.record({
      owner: OWNER,
      pid: shim.pid,
      command: "opencode",
      args: SERVE,
    });
    await registry.captureDescendants?.(record.id);
  }

  test("reaps a server started through a Windows .cmd shim", async () => {
    const table = new FakeTable([shim]);
    await recordShimmedServer(table);
    const stopped = new FakeTerminator(table);

    const result = await registryFor(table, stopped.terminate).reapStale();

    expect(stopped.pids).toEqual([shim.pid]);
    expect(result).toMatchObject({ terminated: 1, mismatched: 0 });
  });

  test("reaps the server when its launcher has already died", async () => {
    const table = new FakeTable([shim, server], { [shim.pid]: [server.pid] });
    await recordShimmedServer(table);
    table.remove(shim.pid);
    const stopped = new FakeTerminator(table);

    const result = await registryFor(table, stopped.terminate).reapStale();

    expect(stopped.pids).toEqual([server.pid]);
    expect(result).toMatchObject({ terminated: 1, dead: 0, removed: 1 });
  });

  test("leaves a process that has since taken the server's PID", async () => {
    const table = new FakeTable([shim, server], { [shim.pid]: [server.pid] });
    await recordShimmedServer(table);
    table.remove(shim.pid);
    // Someone else's server, with the same command line, on the reused PID.
    table.add({ ...server, startedAt: "another-start" });
    const stopped = new FakeTerminator(table);

    const result = await registryFor(table, stopped.terminate).reapStale();

    expect(stopped.pids).toEqual([]);
    expect(result).toMatchObject({ terminated: 0, mismatched: 1 });
  });

  test("never stops a process whose start time was not recorded", async () => {
    const table = new FakeTable([]);
    await registryFor(table).record({ owner: OWNER, pid: 5001, command: "opencode", args: SERVE });
    table.add({ pid: 5001, commandLine: `opencode ${SERVE.join(" ")}`, startedAt: "unknown" });
    const stopped = new FakeTerminator(table);

    await registryFor(table, stopped.terminate).reapStale();

    expect(stopped.pids).toEqual([]);
  });

  test("leaves the servers of a daemon that is still running", async () => {
    const daemon = { pid: process.pid, commandLine: "amble daemon", startedAt: "daemon-start" };
    const table = new FakeTable([daemon, shim]);
    await recordShimmedServer(table);
    const stopped = new FakeTerminator(table);
    const registry = registryFor(table, stopped.terminate);

    const result = await registry.reapStale();

    expect(stopped.pids).toEqual([]);
    expect(result.removed).toBe(0);
    expect(await registry.list()).toHaveLength(1);

    table.remove(daemon.pid);
    await registry.reapStale();
    expect(stopped.pids).toEqual([shim.pid]);
  });

  test("reaps an orphan recorded only by its exited launcher, and nothing else", async () => {
    const launched = 1_796_000_000_000;
    const at = (pid: number, offsetMs: number, commandLine = server.commandLine) => ({
      pid,
      commandLine,
      startedAt: `/Date(${launched + offsetMs})/`,
    });
    const table = new FakeTable([at(shim.pid, 0, shimLine)]);
    await registryFor(table).record({
      owner: OWNER,
      pid: shim.pid,
      command: "opencode",
      args: SERVE,
    });
    table.remove(shim.pid);
    const orphans = [
      at(6001, 800),
      // Started long after: its parent is a later owner of the launcher's PID.
      at(6002, 3_600_000),
      // Older than the launcher, so not its child.
      at(6003, -800),
      at(6004, 800, "node other-tool.js"),
    ];
    for (const orphan of orphans) table.add(orphan);
    table.orphans[shim.pid] = orphans.map((orphan) => orphan.pid);
    const stopped = new FakeTerminator(table);

    const result = await registryFor(table, stopped.terminate).reapStale();

    expect(stopped.pids).toEqual([6001]);
    expect(result).toMatchObject({ terminated: 1, removed: 1 });
  });

  test("a capture that finishes after removal does not restore the record", async () => {
    const table = new FakeTable([shim, server], { [shim.pid]: [server.pid] });
    const registry = registryFor(table);
    const record = await registry.record({
      owner: OWNER,
      pid: shim.pid,
      command: "opencode",
      args: SERVE,
    });

    await Promise.all([registry.captureDescendants?.(record.id), registry.remove(record.id)]);

    expect(await registry.list()).toEqual([]);
  });
});

describe("with real processes", () => {
  test("reclaims a fake server that outlived its launcher", async () => {
    const { launcher, serverPid } = await startFakeServer(home);
    const registry = createManagedProcessRegistry({
      paseoHome: home,
      processTable: createSystemManagedProcessTable(),
      terminateProcess: terminateWithTreeKill,
      logger: createTestLogger(),
    });
    const record = await registry.record({
      owner: OWNER,
      pid: launcher.pid!,
      command: process.execPath,
      args: [path.join(home, "launcher.cjs"), ...SERVE],
    });
    await registry.captureDescendants?.(record.id);
    // The daemon that wrote the record is gone.
    const file = path.join(home, "runtime", "managed-processes", `${record.id}.json`);
    const stored = JSON.parse(await readFile(file, "utf8"));
    await writeFile(file, JSON.stringify({ ...stored, daemon: undefined }));
    const exited = new Promise((resolve) => launcher.once("exit", resolve));
    launcher.kill("SIGKILL");
    await exited;
    expect(isAlive(serverPid)).toBe(true);
    const orphan = await captureProcessIdentity(serverPid);

    const result = await registry.reapStale();

    expect(result).toMatchObject({ terminated: 1, errors: [] });
    await waitForProcessExit(orphan, { timeoutMs: 5_000 });
  }, 60_000);

  // A record from a build that never captured the server. Only Windows keeps the parent link.
  test.runIf(process.platform === "win32")(
    "reclaims a fake orphan known only through its launcher's record",
    async () => {
      const { launcher, serverPid } = await startFakeServer(home);
      const registry = createManagedProcessRegistry({
        paseoHome: home,
        processTable: createSystemManagedProcessTable(),
        terminateProcess: terminateWithTreeKill,
        logger: createTestLogger(),
      });
      const record = await registry.record({
        owner: OWNER,
        pid: launcher.pid!,
        command: process.execPath,
        args: [path.join(home, "launcher.cjs"), ...SERVE],
      });
      const file = path.join(home, "runtime", "managed-processes", `${record.id}.json`);
      const stored = JSON.parse(await readFile(file, "utf8"));
      await writeFile(file, JSON.stringify({ ...stored, daemon: undefined }));
      const exited = new Promise((resolve) => launcher.once("exit", resolve));
      launcher.kill("SIGKILL");
      await exited;
      const orphan = await captureProcessIdentity(serverPid);

      const result = await registry.reapStale();

      expect(result).toMatchObject({ terminated: 1, errors: [] });
      await waitForProcessExit(orphan, { timeoutMs: 5_000 });
    },
    60_000,
  );

  test("stops a fake server when the daemon exits without stopping it", async () => {
    await writeFakeServer(home);
    const guard = pathToFileURL(fileURLToPath(new URL("./exit-guard.ts", import.meta.url))).href;
    const daemon = path.join(home, "daemon.mts");
    await writeFile(
      daemon,
      `
      import { spawn } from "node:child_process";
      import { existsSync } from "node:fs";
      import { stopWithDaemon } from ${JSON.stringify(guard)};
      const launcher = spawn(process.execPath, ${JSON.stringify([path.join(home, "launcher.cjs"), ...SERVE])}, {
        detached: process.platform !== "win32",
        stdio: "ignore",
      });
      stopWithDaemon(launcher);
      setInterval(() => {
        if (existsSync(${JSON.stringify(path.join(home, "daemon.exit"))})) process.exit(0);
      }, 50);
    `,
    );
    const run = spawn(process.execPath, ["--import", import.meta.resolve("tsx"), daemon], {
      stdio: "inherit",
    });
    const daemonExited = new Promise((resolve) => run.once("exit", resolve));
    const serverPid = await vi.waitFor(
      async () => {
        const pid = Number(await readFile(path.join(home, "server.pid"), "utf8"));
        if (!pid) throw new Error("server not started");
        return pid;
      },
      { timeout: 10_000 },
    );
    fakeServers.push(serverPid);
    const server = await captureProcessIdentity(serverPid);
    await writeFile(path.join(home, "daemon.exit"), "");
    await daemonExited;
    await waitForProcessExit(server, { timeoutMs: 5_000 });
  }, 60_000);
});

/**
 * A launcher that starts the "server" as its own child, like an npm shim does. Node on Windows
 * ends its attached children with itself, which `cmd.exe` does not, so the child is detached.
 */
async function writeFakeServer(directory: string): Promise<void> {
  await writeFile(
    path.join(directory, "server.cjs"),
    `require("node:fs").writeFileSync(${JSON.stringify(path.join(directory, "server.pid"))}, String(process.pid));
     setTimeout(() => {}, 60000);`,
  );
  await writeFile(
    path.join(directory, "launcher.cjs"),
    `require("node:child_process").spawn(process.execPath,
       [${JSON.stringify(path.join(directory, "server.cjs"))}, ...process.argv.slice(2)],
       { stdio: "ignore", detached: process.platform === "win32" });
     setTimeout(() => {}, 60000);`,
  );
}

async function startFakeServer(
  directory: string,
): Promise<{ launcher: ChildProcess; serverPid: number }> {
  await writeFakeServer(directory);
  const launcher = spawn(process.execPath, [path.join(directory, "launcher.cjs"), ...SERVE], {
    detached: process.platform !== "win32",
    stdio: "ignore",
  });
  fakeServers.push(launcher.pid!);
  const serverPid = await vi.waitFor(
    async () => {
      const pid = Number(await readFile(path.join(directory, "server.pid"), "utf8"));
      if (!pid) throw new Error("server not started");
      return pid;
    },
    { timeout: 10_000 },
  );
  fakeServers.push(serverPid);
  return { launcher, serverPid };
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function registryFor(table: ManagedProcessTable, terminateProcess?: ProcessTerminator) {
  return createManagedProcessRegistry({
    paseoHome: home,
    processTable: table,
    terminateProcess: terminateProcess ?? (async () => "terminated"),
    logger: createTestLogger(),
  });
}

class FakeTable implements ManagedProcessTable {
  private readonly snapshots = new Map<number, ManagedProcessSnapshot>();
  readonly orphans: Record<number, number[]> = {};

  constructor(
    snapshots: ManagedProcessSnapshot[],
    private readonly children: Record<number, number[]> = {},
  ) {
    for (const snapshot of snapshots) this.add(snapshot);
  }

  add(snapshot: ManagedProcessSnapshot): void {
    this.snapshots.set(snapshot.pid, snapshot);
  }

  remove(pid: number): void {
    this.snapshots.delete(pid);
  }

  async inspect(pid: number): Promise<ManagedProcessInspection> {
    const snapshot = this.snapshots.get(pid);
    return snapshot ? { status: "alive", snapshot } : { status: "not-found" };
  }

  async listDescendants(pid: number): Promise<ManagedProcessSnapshot[]> {
    return (this.children[pid] ?? []).flatMap((child) => this.snapshots.get(child) ?? []);
  }

  async listOrphans(pid: number): Promise<ManagedProcessSnapshot[]> {
    return (this.orphans[pid] ?? []).flatMap((child) => this.snapshots.get(child) ?? []);
  }
}

class FakeTerminator {
  readonly pids: number[] = [];

  constructor(private readonly table: FakeTable) {}

  readonly terminate: ProcessTerminator = async (target) => {
    this.pids.push(target.pid ?? -1);
    this.table.remove(target.pid ?? -1);
    return "terminated";
  };
}
