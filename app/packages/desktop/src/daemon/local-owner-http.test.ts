import http from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { requestLocalOwner } from "./local-owner-http.js";

const fixture = vi.hoisted(() => ({
  status: {
    serverId: "srv_test",
    status: "running",
    listen: null as string | null,
    hostname: "test-host",
    pid: 1,
    home: "",
    version: null,
    desktopManaged: false,
    ownedByDesktop: false,
    startedAt: null,
    error: null,
  },
  homePipe: "",
}));

vi.mock("./daemon-manager.js", () => ({
  resolveDesktopDaemonStatus: () => Promise.resolve({ ...fixture.status }),
}));

vi.mock("@getpaseo/server/desktop-daemon-listen", () => ({
  desktopDaemonListen: (home: string) => {
    if (home !== "managed-home") {
      throw new Error("[Config] Desktop daemon home must be absolute.");
    }
    return fixture.homePipe;
  },
}));

function pipePath(): string {
  if (process.platform === "win32") {
    return `\\\\.\\pipe\\amble-owner-http-test-${randomUUID()}`;
  }
  return path.join(tmpdir(), `amble-owner-http-test-${randomUUID()}.sock`);
}

let servers: http.Server[] = [];
let statusPipe = "";

async function servePipe(
  onRequest: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<string> {
  const socketPath = pipePath();
  const server = http.createServer(onRequest);
  servers.push(server);
  server.listen(socketPath);
  await once(server, "listening");
  return socketPath;
}

function ownerOk(_req: http.IncomingMessage, res: http.ServerResponse): void {
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ serverId: "srv_test", principals: [], permissions: [] }));
}

beforeEach(() => {
  servers = [];
  statusPipe = "";
  fixture.homePipe = "";
  fixture.status.listen = null;
  fixture.status.home = "";
  fixture.status.desktopManaged = false;
  fixture.status.status = "running";
});

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("uses the status pipe directly for pipe daemons", async () => {
  statusPipe = await servePipe(ownerOk);
  fixture.status.listen = statusPipe;
  await expect(requestLocalOwner("remote-access", "/")).resolves.toEqual({
    serverId: "srv_test",
    principals: [],
    permissions: [],
  });
});

test("falls back to the home pipe for desktop-managed TCP daemons", async () => {
  fixture.homePipe = await servePipe(ownerOk);
  fixture.status.listen = "127.0.0.1:6777";
  fixture.status.home = "managed-home";
  fixture.status.desktopManaged = true;
  await expect(requestLocalOwner("remote-access", "/")).resolves.toEqual({
    serverId: "srv_test",
    principals: [],
    permissions: [],
  });
});

test("keeps unmanaged TCP daemons unavailable without dialing TCP", async () => {
  fixture.status.listen = "127.0.0.1:6777";
  fixture.status.home = "";
  fixture.status.desktopManaged = false;
  await expect(requestLocalOwner("remote-access", "/")).rejects.toThrow(
    "PREVIEW_LOCAL_OWNER_REQUIRED",
  );
});

test("reports an unreachable managed home pipe as host unavailable", async () => {
  fixture.homePipe = pipePath();
  fixture.status.listen = "127.0.0.1:6777";
  fixture.status.home = "managed-home";
  fixture.status.desktopManaged = true;
  await expect(requestLocalOwner("remote-access", "/")).rejects.toThrow("PREVIEW_HOST_UNAVAILABLE");
});

test("a daemon denial over the pipe is reported instead of retried elsewhere", async () => {
  statusPipe = await servePipe((_req, res) => {
    res.statusCode = 403;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ code: "OWNER_APPROVAL_DENIED" }));
  });
  fixture.homePipe = pipePath();
  fixture.status.listen = statusPipe;
  fixture.status.home = "managed-home";
  fixture.status.desktopManaged = true;
  await expect(requestLocalOwner("remote-access", "/approve", {})).rejects.toThrow(
    "PREVIEW_OWNER_REQUEST_DENIED",
  );
});

test.each(["remote-access", "web-access", "client-preview"] as const)(
  "preserves the bounded web setup refusal for %s over local IPC without retry",
  async (feature) => {
    const requests = vi.fn();
    fixture.status.listen = await servePipe((_req, res) => {
      requests();
      res.statusCode = 409;
      res.end(JSON.stringify({ code: "WEB_ACCESS_UNAVAILABLE", detail: "private host path" }));
    });
    fixture.status.home = "managed-home";
    fixture.status.desktopManaged = true;
    fixture.homePipe = pipePath();
    await expect(requestLocalOwner(feature, "/approve", {})).rejects.toThrow(
      /^WEB_ACCESS_UNAVAILABLE$/,
    );
    expect(requests).toHaveBeenCalledOnce();
  },
);

test.each(["OWNER_APPROVAL_DENIED", "private host path", "WEB_ACCESS_UNAVAILABLE-extra"])(
  "does not expose arbitrary refusal %s from a local owner response",
  async (code) => {
    fixture.status.listen = await servePipe((_req, res) => {
      res.statusCode = 409;
      res.end(JSON.stringify({ code }));
    });
    await expect(requestLocalOwner("remote-access", "/approve", {})).rejects.toThrow(
      /^PREVIEW_OWNER_REQUEST_DENIED$/,
    );
  },
);

test("keeps other client-preview route failures generic", async () => {
  fixture.status.listen = await servePipe((_req, res) => {
    res.statusCode = 409;
    res.end(JSON.stringify({ code: "WEB_ACCESS_UNAVAILABLE" }));
  });
  await expect(requestLocalOwner("client-preview", "/host")).rejects.toThrow(
    /^PREVIEW_OWNER_REQUEST_DENIED$/,
  );
});

test.each([
  { route: "/sign-out", status: 404, code: "ACCOUNT_ACCESS_HOST_UNSUPPORTED" },
  { route: "/sign-out", status: 503, code: "PREVIEW_OWNER_REQUEST_DENIED" },
  { route: "/clear", status: 404, code: "PREVIEW_OWNER_REQUEST_DENIED" },
])("account request $route refused with $status reports $code", async ({ route, status, code }) => {
  fixture.status.listen = await servePipe((_req, res) => {
    res.statusCode = status;
    res.end("<!DOCTYPE html>");
  });
  await expect(requestLocalOwner("account-access", route, {})).rejects.toThrow(
    new RegExp(`^${code}$`),
  );
});
