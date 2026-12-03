import http from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  ManagerLifecycleRequestSchema,
  ManagerLifecycleResultSchema,
} from "@getpaseo/protocol/manager-lifecycle";
import { requestManagerLifecycleStop } from "./native.js";

const fixture = vi.hoisted(() => ({ homePipe: "", status: vi.fn() }));
vi.mock("../../../daemon/daemon-manager.js", () => ({
  resolveDesktopDaemonStatus: fixture.status,
}));
vi.mock("@getpaseo/server/desktop-daemon-listen", () => ({
  desktopDaemonListen: () => fixture.homePipe,
}));
const request = ManagerLifecycleRequestSchema.parse({
  version: 1,
  requestId: "native-quit",
  purpose: "desktop_quit",
  expectedInstance: { hostId: "physical", pid: 101, startedAt: "2026-10-13T00:00:00.000Z" },
});
let servers: http.Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  fixture.status.mockClear();
});
async function nativePipe(statusCode = 200) {
  const pipe =
    process.platform === "win32"
      ? `\\\\.\\pipe\\manager-lifecycle-${randomUUID()}`
      : path.join(tmpdir(), `manager-lifecycle-${randomUUID()}.sock`);
  const seen = vi.fn();
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (value) => {
      body += value;
    });
    req.on("end", () => {
      seen(req.method, req.url, ManagerLifecycleRequestSchema.parse(JSON.parse(body)));
      res.statusCode = statusCode;
      res.end(
        JSON.stringify(
          ManagerLifecycleResultSchema.parse({
            version: 1,
            requestId: request.requestId,
            instance: request.expectedInstance,
            ...(statusCode === 200
              ? { kind: "retained", reason: "approved_manager_work" }
              : { kind: "refused", code: "MANAGER_ACCESS_DENIED" }),
          }),
        ),
      );
    });
  });
  servers.push(server);
  server.listen(pipe);
  await once(server, "listening");
  return { pipe, seen };
}
test.each(["primary", "managed-secondary"])(
  "captured %s native pipe carries canonical request without status rediscovery or TCP",
  async (kind) => {
    const { pipe, seen } = await nativePipe();
    fixture.homePipe = pipe;
    const response = await requestManagerLifecycleStop(
      {
        home: "captured-home",
        listen: kind === "primary" ? pipe : "127.0.0.1:6777",
        desktopManaged: kind !== "primary",
      },
      request,
      new AbortController().signal,
    );
    expect(ManagerLifecycleResultSchema.parse(response).kind).toBe("retained");
    expect(seen).toHaveBeenCalledExactlyOnceWith(
      "POST",
      "/api/manager-lifecycle/stop-if-idle",
      request,
    );
    expect(fixture.status).not.toHaveBeenCalled();
  },
);
test("native host refusal stays authoritative instead of trying a different pipe", async () => {
  const { pipe, seen } = await nativePipe(403);
  fixture.homePipe = "unavailable-secondary";
  const result = await requestManagerLifecycleStop(
    { home: "captured-home", listen: pipe, desktopManaged: true },
    request,
    new AbortController().signal,
  );
  expect(ManagerLifecycleResultSchema.parse(result)).toMatchObject({
    kind: "refused",
    code: "MANAGER_ACCESS_DENIED",
  });
  expect(seen).toHaveBeenCalledOnce();
});
test("unmanaged TCP and aborted native requests never acquire another endpoint", async () => {
  await expect(
    requestManagerLifecycleStop(
      { home: "captured-home", listen: "127.0.0.1:6777", desktopManaged: false },
      request,
      new AbortController().signal,
    ),
  ).rejects.toThrow("PREVIEW_LOCAL_OWNER_REQUIRED");
  const abort = new AbortController();
  abort.abort();
  await expect(
    requestManagerLifecycleStop(
      { home: "captured-home", listen: "127.0.0.1:6777", desktopManaged: true },
      request,
      abort.signal,
    ),
  ).rejects.toThrow("MANAGER_UNAVAILABLE");
  expect(fixture.status).not.toHaveBeenCalled();
});
