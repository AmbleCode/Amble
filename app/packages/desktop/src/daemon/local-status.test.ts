import http from "node:http";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readLocalDaemonStatus } from "./local-status.js";

const mocks = vi.hoisted(() => ({
  readDaemonInstance: vi.fn(),
  readLegacyLocalCredentialForTarget: vi.fn(),
}));
vi.mock("@getpaseo/server/daemon-files", () => ({
  ...mocks,
  isSameDaemonInstance: (
    a: { pid: number; startedAt: string },
    b: { pid: number; startedAt: string },
  ) => a.pid === b.pid && a.startedAt === b.startedAt,
}));

let server: http.Server | undefined;
const home = path.join(tmpdir(), "amble-status-fixture");
function lock(listen: string | null) {
  return {
    pid: 123,
    startedAt: "2026-10-18T18:00:00Z",
    hostname: "fixture",
    uid: 0,
    serverId: "host-a",
    desktopManaged: true,
    listen,
  };
}
beforeEach(() => {
  mocks.readDaemonInstance.mockReset();
  mocks.readLegacyLocalCredentialForTarget.mockReset().mockReturnValue("local-fixture-credential");
});
afterEach(async () => {
  server?.closeAllConnections();
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = undefined;
  vi.useRealTimers();
});
async function serve(handler: http.RequestListener, tcp = false) {
  server = http.createServer(handler);
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-status-${randomUUID()}`
      : path.join(tmpdir(), `amble-status-${randomUUID()}.sock`);
  await new Promise<void>((resolve, reject) => {
    server!.once("error", reject);
    if (tcp) server!.listen(0, "127.0.0.1", resolve);
    else server!.listen(socketPath, resolve);
  });
  const address = server.address();
  const listen = typeof address === "object" && address ? `127.0.0.1:${address.port}` : socketPath;
  mocks.readDaemonInstance.mockResolvedValue(lock(listen));
  return listen;
}

it("returns stopped or starting from the live lock without connecting or reading credentials", async () => {
  mocks.readDaemonInstance.mockResolvedValueOnce(null).mockResolvedValueOnce(lock(null));
  expect(await readLocalDaemonStatus(home)).toEqual({ localDaemon: "stopped" });
  expect(await readLocalDaemonStatus(home)).toMatchObject({
    localDaemon: "not_ready",
    listen: null,
  });
  expect(mocks.readLegacyLocalCredentialForTarget).not.toHaveBeenCalled();
});

it.each([false, true])("reads live version over captured local transport (TCP=%s)", async (tcp) => {
  const requests: Array<{ path: string | undefined; auth: string | undefined }> = [];
  const listen = await serve((req, res) => {
    requests.push({ path: req.url, auth: req.headers.authorization });
    res.end(
      JSON.stringify({
        status: "server_info",
        serverId: "host-a",
        version: "0.1.7",
        runningAgentCount: 2,
      }),
    );
  }, tcp);
  expect(await readLocalDaemonStatus(home)).toMatchObject({
    localDaemon: "running",
    pid: 123,
    serverId: "host-a",
    daemonVersion: "0.1.7",
    runningAgentCount: 2,
    listen,
  });
  expect(requests).toEqual([{ path: "/api/status", auth: undefined }]);
  expect(mocks.readLegacyLocalCredentialForTarget).not.toHaveBeenCalled();
});

it("answers a 401 challenge with the existing credential for the captured target", async () => {
  const headers: Array<string | undefined> = [];
  const listen = await serve((req, res) => {
    headers.push(req.headers.authorization);
    if (req.headers.authorization !== "Bearer local-fixture-credential") {
      res.statusCode = 401;
      res.end("unauthorized");
    } else res.end(JSON.stringify({ serverId: "host-a", version: "0.1.7" }));
  }, true);
  expect(await readLocalDaemonStatus(home)).toMatchObject({ localDaemon: "running" });
  expect(headers).toEqual([undefined, "Bearer local-fixture-credential"]);
  expect(mocks.readLegacyLocalCredentialForTarget).toHaveBeenCalledWith(home, listen);
});

it("asks over the owner endpoint, without a credential, when the daemon publishes one", async () => {
  const headers: Array<string | undefined> = [];
  const owner = await serve((req, res) => {
    headers.push(req.headers.authorization);
    res.end(JSON.stringify({ serverId: "host-a", version: "0.1.7" }));
  });
  mocks.readDaemonInstance.mockResolvedValue({
    ...lock("192.0.2.1:6767"),
    ownerEndpoint: owner,
  });
  expect(await readLocalDaemonStatus(home)).toMatchObject({ localDaemon: "running" });
  expect(headers).toEqual([undefined]);
  expect(mocks.readLegacyLocalCredentialForTarget).not.toHaveBeenCalled();
});

it.each(["pid", "listen", "serverId", "startedAt"])(
  "denies changed %s during the request",
  async (field) => {
    const listen = await serve((_req, res) => {
      mocks.readDaemonInstance.mockResolvedValue({
        ...lock(listen),
        [field]: field === "pid" ? 999 : "changed",
      });
      res.end(JSON.stringify({ serverId: "host-a", version: "0.1.7" }));
    });
    await expect(readLocalDaemonStatus(home)).rejects.toThrow("DAEMON_REPLACED");
  },
);

it("denies an endpoint whose live identity differs from the lock", async () => {
  await serve((_req, res) =>
    res.end(JSON.stringify({ serverId: "another-host", version: "0.1.7" })),
  );
  await expect(readLocalDaemonStatus(home)).rejects.toThrow("DAEMON_REPLACED");
});

it("never sends local credentials to a nonlocal endpoint", async () => {
  mocks.readDaemonInstance.mockResolvedValue(lock("192.0.2.1:6767"));
  await expect(readLocalDaemonStatus(home)).rejects.toThrow("DAEMON_UNREACHABLE");
  expect(mocks.readLegacyLocalCredentialForTarget).not.toHaveBeenCalled();
});

it.each([401, 403])("preserves HTTP %s denial", async (code) => {
  await serve((_req, res) => {
    res.statusCode = code;
    res.end("denied");
  });
  await expect(readLocalDaemonStatus(home)).rejects.toThrow(`HTTP ${code}`);
});

it.each(["{}", '{"serverId":"","version":"0.1.7"}', "[1,2]", "not-json"])(
  "denies malformed status %s",
  async (body) => {
    await serve((_req, res) => res.end(body));
    await expect(readLocalDaemonStatus(home)).rejects.toThrow();
  },
);

it("bounds oversized status responses", async () => {
  await serve((_req, res) => res.end("x".repeat(65_537)));
  await expect(readLocalDaemonStatus(home)).rejects.toThrow("size limit");
});

it("bounds a host that does not complete status", async () => {
  let sawRequest!: () => void;
  const requested = new Promise<void>((resolve) => {
    sawRequest = resolve;
  });
  await serve(() => sawRequest());
  const result = readLocalDaemonStatus(home);
  const failed = expect(result).rejects.toThrow("DAEMON_REQUEST_TIMEOUT");
  await requested;
  await failed;
}, 10_000);
