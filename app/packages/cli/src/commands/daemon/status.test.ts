import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Command } from "commander";
import { DaemonConnectionError } from "@getpaseo/client/internal/daemon-client";
import { runStatusCommand } from "./status.js";

const mocks = vi.hoisted(() => ({
  readInstance: vi.fn(),
  connect: vi.fn(),
}));

vi.mock("@getpaseo/server/daemon-control", () => ({
  readDaemonInstance: mocks.readInstance,
  daemonLogPath: () => "daemon.log",
  isSameDaemonInstance: (a: { pid: number }, b: { pid: number }) => a.pid === b.pid,
  DaemonInstanceError: class extends Error {
    constructor(
      public code: string,
      message: string,
    ) {
      super(message);
    }
  },
}));
vi.mock("@getpaseo/server/configuration", () => ({
  readPersistedConfig: () => ({}),
  resolveConfigFromPersisted: () => ({ listen: "test-pipe" }),
  getMainListenAddress: (listen: string) => listen.split(",", 1)[0].trim(),
}));
vi.mock("../../utils/client.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../utils/client.js")>()),
  connectToDaemon: mocks.connect,
  buildDaemonConnectionCommandError: ({ error }: { error: unknown }) => error,
}));
vi.mock("../../output/index.js", () => ({
  withOutput: (action: unknown) => action,
  toCommandError: (error: { code: string; message: string }) => ({
    code: error.code,
    message: error.message,
  }),
}));

const localTarget = { kind: "instance" as const, home: "test-home" };
const endpointTarget = { kind: "endpoint" as const, host: "127.0.0.1:1234" };
const instance = { pid: 42, listen: "test-pipe", startedAt: "2026-10-23T00:00:00Z" };
const details = { version: "0.1.8", pid: 43, nodePath: "node", providers: [], relay: null };
let client: {
  isConnected: boolean;
  getDaemonStatus: ReturnType<typeof vi.fn>;
  getLastServerInfoMessage: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};

function run(target = localTarget as typeof localTarget | typeof endpointTarget) {
  return runStatusCommand({ daemonTarget: target }, new Command());
}

describe("daemon status observation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.readInstance.mockReset().mockResolvedValue(instance);
    mocks.connect.mockReset();
    client = {
      isConnected: true,
      getDaemonStatus: vi.fn().mockResolvedValue(details),
      getLastServerInfoMessage: vi.fn().mockReturnValue({ serverId: "server", version: "0.1.8" }),
      close: vi.fn().mockResolvedValue(undefined),
    };
    mocks.connect.mockResolvedValue(client);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns fast replies immediately without a minimum wait or retries", async () => {
    const start = Date.now();
    const result = await run();
    expect(Date.now()).toBe(start);
    expect(result.data).toMatchObject({
      localDaemon: "running",
      connectedDaemon: "reachable",
      statusDetails: "available",
      workerPid: 43,
    });
    expect(result.data).not.toHaveProperty("ready");
    expect(result.schema.renderHuman()).toMatch(/statusDetails: available/);
    expect(mocks.connect).toHaveBeenCalledTimes(1);
    expect(client.getDaemonStatus).toHaveBeenCalledTimes(1);
    expect(client.close).toHaveBeenCalledOnce();
  });

  it.each([localTarget, endpointTarget])(
    "accepts a 2371 ms cold provider response for $kind",
    async (target) => {
      client.getDaemonStatus.mockImplementation(({ timeout }: { timeout: number }) =>
        replyWithinDeadline(timeout, details),
      );
      const result = run(target);
      await vi.advanceTimersByTimeAsync(2371);
      expect((await result).data).toMatchObject({ statusDetails: "available", workerPid: 43 });
      expect(client.getDaemonStatus).toHaveBeenCalledTimes(1);
      expect(client.close).toHaveBeenCalledOnce();
    },
  );

  it("bounds missing details and describes starting or busy without inventing worker facts", async () => {
    client.getDaemonStatus.mockImplementation(({ timeout }: { timeout: number }) =>
      missingReply(timeout),
    );
    const pending = run();
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await pending;
    expect(result.data).toMatchObject({
      localDaemon: "running",
      connectedDaemon: "reachable",
      statusDetails: "starting_or_busy",
    });
    expect(result.data.note).toMatch(/still starting or busy.*DAEMON_REQUEST_TIMEOUT.*Retry/);
    expect(result.schema.renderHuman()).toMatch(/statusDetails: starting_or_busy/);
    expect(result.data).not.toHaveProperty("workerPid");
    expect(result.data).not.toHaveProperty("providers");
    expect(result.data).not.toHaveProperty("ready");
    expect(client.getDaemonStatus).toHaveBeenCalledTimes(1);
    expect(client.close).toHaveBeenCalledOnce();
  });

  it("preserves explicit endpoint timeout errors", async () => {
    client.getDaemonStatus.mockRejectedValue(timeoutError());
    await expect(run(endpointTarget)).rejects.toMatchObject({
      code: "DAEMON_REQUEST_TIMEOUT",
      details: { connectedDaemon: "reachable", statusDetails: "unavailable" },
    });
    expect(client.close).toHaveBeenCalledOnce();
  });

  it.each(["AUTH_REQUIRED", "AUTH_FAILED"])("does not fetch details after %s", async (code) => {
    mocks.connect.mockRejectedValue({ code, message: "Credential rejected" });
    const result = await run();
    expect(result.data).toMatchObject({
      connectedDaemon: code === "AUTH_REQUIRED" ? "auth_required" : "auth_failed",
      statusDetails: "unavailable",
    });
    expect(client.getDaemonStatus).not.toHaveBeenCalled();
  });

  it("gives cold authentication time to complete before asking for status", async () => {
    mocks.connect.mockImplementation(({ timeout }: { timeout: number }) =>
      replyWithinDeadline(timeout, client),
    );
    const pending = run();
    await vi.advanceTimersByTimeAsync(2000);
    expect(client.getDaemonStatus).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(371);
    expect((await pending).data.statusDetails).toBe("available");
  });

  it("rejects a supervisor replacement even after a detail timeout", async () => {
    mocks.readInstance
      .mockResolvedValueOnce(instance)
      .mockResolvedValueOnce({ ...instance, pid: 99 });
    client.getDaemonStatus.mockRejectedValue(timeoutError());
    await expect(run()).rejects.toMatchObject({ code: "DAEMON_REPLACED" });
    expect(client.close).toHaveBeenCalledOnce();
  });

  it("does not soften lost connections or other RPC failures into starting", async () => {
    client.isConnected = false;
    client.getDaemonStatus.mockRejectedValue(timeoutError());
    await expect(run()).rejects.toMatchObject({ details: { connectedDaemon: "unreachable" } });
    client.isConnected = true;
    client.getDaemonStatus.mockRejectedValue({ code: "permission_denied", message: "Denied" });
    await expect(run()).rejects.toMatchObject({ code: "permission_denied" });
    expect(client.close).toHaveBeenCalledTimes(2);
  });

  it("keeps a desktop-managed daemon with no process stopped and unprobed", async () => {
    mocks.readInstance.mockResolvedValue(null);
    const result = await run();
    expect(result.data).toMatchObject({ localDaemon: "stopped", connectedDaemon: "not_probed" });
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it("shows starting while the live supervisor has no published endpoint", async () => {
    mocks.readInstance.mockResolvedValue({ ...instance, listen: null });
    const result = await run();
    expect(result.data).toMatchObject({
      localDaemon: "not_ready",
      connectedDaemon: "not_probed",
      statusDetails: "starting",
    });
    expect(result.data.note).toMatch(/endpoint is not published/);
    expect(mocks.connect).not.toHaveBeenCalled();
    expect(result.data).not.toHaveProperty("workerPid");
  });
});

function timeoutError(timeout = 10_000) {
  return new DaemonConnectionError(
    `Timeout waiting for message (${timeout}ms)`,
    "DAEMON_REQUEST_TIMEOUT",
  );
}

function replyWithinDeadline<T>(timeout: number, value: T): Promise<T> {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(timeoutError(timeout)), timeout);
    setTimeout(() => {
      clearTimeout(deadline);
      resolve(value);
    }, 2371);
  });
}

function missingReply(timeout: number): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(timeoutError(timeout)), timeout));
}
