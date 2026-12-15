// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { EventEmitter } from "node:events";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createOsSocketOwnerVerifier,
  findDarwinLoopbackSocketUid,
  findLinuxLoopbackSocketUid,
  parseWindowsLoopbackSocketOwner,
} from "./socket-owner.js";

describe("OS loopback socket owner verification", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  test("parses Linux /proc/net/tcp for matching 127.0.0.1 client->server connection UID", () => {
    // 127.0.0.1 in little-endian hex is 0100007F.
    // clientPort = 45678 = 0xB26E, serverPort = 1080 = 0x0438
    const sample = [
      "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode",
      "   0: 0100007F:0438 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 12345 1 0000000000000000 100 0 0 10 0",
      "   1: 0100007F:B26E 0100007F:0438 01 00000000:00000000 00:00000000 00000000  1001        0 12346 1 0000000000000000 20 4 30 10 -1",
      "   2: 0100007F:0438 0100007F:B26E 01 00000000:00000000 00:00000000 00000000  1000        0 12347 1 0000000000000000 20 4 30 10 -1",
    ].join("\n");

    expect(findLinuxLoopbackSocketUid(sample, 45678, 1080)).toBe(1001);
    expect(findLinuxLoopbackSocketUid(sample, 45679, 1080)).toBeNull();
  });

  test("parses macOS lsof machine-readable output for client UID", () => {
    const sample = ["p1234", "u501", "f12", "n127.0.0.1:45678->127.0.0.1:1080"].join("\n");
    expect(findDarwinLoopbackSocketUid(sample, 45678, 1080)).toBe(501);
    expect(findDarwinLoopbackSocketUid(sample, 45679, 1080)).toBeNull();
  });

  test("parses Windows PowerShell owner SID output", () => {
    expect(parseWindowsLoopbackSocketOwner("S-1-5-21-100-200-300-1001\r\n")).toBe(
      "S-1-5-21-100-200-300-1001",
    );
    expect(parseWindowsLoopbackSocketOwner("   \n")).toBeNull();
  });

  test("admits matching UID and rejects foreign UID or lookup failure on Linux", async () => {
    const procContent = [
      "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode",
      "   1: 0100007F:C350 0100007F:1F90 01 00000000:00000000 00:00000000 00000000  1000        0 12346",
      "   2: 0100007F:C351 0100007F:1F90 01 00000000:00000000 00:00000000 00000000  2000        0 12347",
    ].join("\n");

    const verify = createOsSocketOwnerVerifier({
      platform: "linux",
      getCurrentUid: () => 1000,
      readFile: async () => procContent,
    });

    // 0xC350 = 50000, 0xC351 = 50001, 0x1F90 = 8080
    expect(await verify({ clientPort: 50000, serverPort: 8080 })).toBe(true);
    expect(await verify({ clientPort: 50001, serverPort: 8080 })).toBe(false);
    expect(await verify({ clientPort: 50002, serverPort: 8080 })).toBe(false);

    const failingVerify = createOsSocketOwnerVerifier({
      platform: "linux",
      getCurrentUid: () => 1000,
      readFile: async () => {
        throw new Error("EACCES");
      },
    });
    expect(await failingVerify({ clientPort: 50000, serverPort: 8080 })).toBe(false);
  });

  test("reuses one persistent worker across lookups on Windows and disposes cleanly", async () => {
    let workersCreated = 0;
    let disposedCount = 0;
    const verify = createOsSocketOwnerVerifier({
      platform: "win32",
      createWindowsWorker: () => {
        workersCreated += 1;
        return {
          lookup: async ({ clientPort }) => clientPort === 50000,
          dispose: () => {
            disposedCount += 1;
          },
        };
      },
    });

    expect(await verify({ clientPort: 50000, serverPort: 8080 })).toBe(true);
    expect(await verify({ clientPort: 50001, serverPort: 8080 })).toBe(false);
    expect(workersCreated).toBe(1);

    verify.dispose?.();
    expect(disposedCount).toBe(1);
  });

  test("looks up macOS socket owners with the system lsof instead of PATH", async () => {
    const commands: string[] = [];
    const verify = createOsSocketOwnerVerifier({
      platform: "darwin",
      getCurrentUid: () => 501,
      execFile: async (command) => {
        commands.push(command);
        if (command !== "/usr/sbin/lsof") {
          throw new Error("spawn ENOEXEC");
        }
        return { stdout: ["p1234", "u501", "n127.0.0.1:50000->127.0.0.1:8080"].join("\n") };
      },
    });

    expect(await verify({ clientPort: 50000, serverPort: 8080 })).toBe(true);
    expect(commands).toEqual(["/usr/sbin/lsof"]);
  });

  test.runIf(process.platform === "darwin")(
    "admits the current user's loopback connection when PATH shadows lsof with a broken binary",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "paseo-lsof-"));
      const server = net.createServer();
      let client: net.Socket | undefined;
      try {
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(0, "127.0.0.1", resolve);
        });
        const serverPort = (server.address() as net.AddressInfo).port;
        client = net.connect(serverPort, "127.0.0.1");
        await new Promise<void>((resolve, reject) => {
          client!.once("error", reject);
          client!.once("connect", resolve);
        });

        const brokenLsof = join(dir, "lsof");
        await writeFile(brokenLsof, Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x07, 0x00, 0x00, 0x01]));
        await chmod(brokenLsof, 0o755);
        vi.stubEnv("PATH", `${dir}:${process.env.PATH ?? ""}`);

        const verify = createOsSocketOwnerVerifier({ platform: "darwin" });
        expect(await verify({ clientPort: client.localPort!, serverPort })).toBe(true);
      } finally {
        client?.destroy();
        if (server.listening) {
          await new Promise((resolve) => server.close(resolve));
        }
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
});

/** Stands in for the PowerShell worker: it reads nothing until the test says it has started. */
function createFakeWorkerProcess() {
  const written: string[] = [];
  const stdout = new EventEmitter();
  const proc = Object.assign(new EventEmitter(), {
    killed: false,
    exitCode: null as number | null,
    kill: () => {
      proc.killed = true;
      return true;
    },
    stdin: Object.assign(new EventEmitter(), {
      write: (line: string) => {
        written.push(line);
        return true;
      },
    }),
    stdout,
  });
  return { proc, written, say: (line: string) => stdout.emit("data", `${line}\r\n`) };
}

describe("Windows owner lookup worker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function start() {
    const workers: Array<ReturnType<typeof createFakeWorkerProcess>> = [];
    const verify = createOsSocketOwnerVerifier({
      platform: "win32",
      spawnWindowsWorkerProcess: () => {
        const worker = createFakeWorkerProcess();
        workers.push(worker);
        return worker.proc;
      },
    });
    const outcomes: boolean[] = [];
    const lookup = (clientPort: number) => {
      void verify({ clientPort, serverPort: 8080 }).then((allowed) => outcomes.push(allowed));
    };
    return { verify, workers, outcomes, lookup };
  }

  test("admits connections that arrive while a slow worker is still starting", async () => {
    const { verify, workers, outcomes, lookup } = start();
    lookup(50000);
    lookup(50001);

    await vi.advanceTimersByTimeAsync(12_000);
    expect(outcomes).toEqual([]);
    expect(workers).toHaveLength(1);

    workers[0]!.say("ready");
    expect(workers[0]!.written).toEqual(["50000 8080 50001 8080\n"]);
    workers[0]!.say("11");
    await vi.advanceTimersByTimeAsync(0);

    expect(outcomes).toEqual([true, true]);
    verify.dispose?.();
  });

  test("can be started before the first connection", () => {
    const { verify, workers } = start();

    verify.prepare?.();

    expect(workers).toHaveLength(1);
    verify.dispose?.();
  });

  test("rejects when a started worker does not answer in time", async () => {
    const { verify, workers, outcomes, lookup } = start();
    lookup(50000);
    workers[0]!.say("ready");

    await vi.advanceTimersByTimeAsync(10_000);

    expect(outcomes).toEqual([false]);
    expect(workers[0]!.proc.killed).toBe(true);
    verify.dispose?.();
  });

  test("rejects every waiting connection when the worker never starts", async () => {
    const { verify, outcomes, lookup, workers } = start();
    lookup(50000);
    lookup(50001);

    await vi.advanceTimersByTimeAsync(30_000);

    expect(outcomes).toEqual([false, false]);
    expect(workers[0]!.proc.killed).toBe(true);
    verify.dispose?.();
  });

  test("answers a burst of connections together when each lookup is slow", async () => {
    const { verify, workers, outcomes, lookup } = start();
    verify.prepare?.();
    workers[0]!.say("ready");
    const ports = Array.from({ length: 40 }, (_, index) => 50000 + index);
    ports.forEach(lookup);

    // Two slow round trips: the first connection, then everything that queued behind it.
    await vi.advanceTimersByTimeAsync(2_500);
    workers[0]!.say("1");
    await vi.advanceTimersByTimeAsync(2_500);
    const queued = ports.slice(1);
    expect(workers[0]!.written[1]).toBe(`${queued.map((port) => `${port} 8080`).join(" ")}\n`);
    workers[0]!.say(`${"1".repeat(queued.length - 1)}0`);
    await vi.advanceTimersByTimeAsync(0);

    expect(outcomes).toEqual([...Array<boolean>(39).fill(true), false]);
    expect(workers).toHaveLength(1);
    verify.dispose?.();
  });

  test("does not fail waiting connections against a replacement worker's start-up", async () => {
    const { verify, workers, outcomes, lookup } = start();
    verify.prepare?.();
    workers[0]!.say("ready");
    lookup(50000);
    lookup(50001);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(outcomes).toEqual([false]);
    expect(workers).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(outcomes).toEqual([false]);
    workers[1]!.say("ready");
    workers[1]!.say("1");
    await vi.advanceTimersByTimeAsync(0);

    expect(outcomes).toEqual([false, true]);
    verify.dispose?.();
  });
});
