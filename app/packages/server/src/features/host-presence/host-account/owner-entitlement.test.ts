import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import express from "express";
import { afterEach, expect, test } from "vitest";

import { createHostAccountAuthorization } from "./authorization.js";
import { createHostCloudEntitlementGate } from "../../account-billing/entitlements/index.js";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { createHostAccountAuthorizationRoutes } from "./owner-routes.js";

const TOKEN = "headerheader.payloadpayload.signaturesignature";
const HOST = "11111111-1111-4111-8111-111111111111";
const servers: http.Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  );
});

/** Mounts the same stack bootstrap uses: owner gate, then JSON parsing, then the routes. */
async function mount(options: { tcp: boolean }) {
  const authorization = createHostAccountAuthorization();
  const app = express();
  app.use("/api/host-account", requirePreviewLocalOwner);
  app.use(express.json());
  app.use("/api/host-account", createHostAccountAuthorizationRoutes(authorization));
  const server = http.createServer(app);
  servers.push(server);
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-host-account-gate-${randomUUID()}`
      : path.join(os.tmpdir(), `amble-host-account-gate-${randomUUID()}.sock`);
  await new Promise<void>((resolve) =>
    options.tcp ? server.listen(0, "127.0.0.1", resolve) : server.listen(socketPath, resolve),
  );
  const connection = options.tcp
    ? { host: "127.0.0.1", port: (server.address() as import("node:net").AddressInfo).port }
    : { socketPath };
  const request = (route: string, body?: unknown) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = http.request(
        {
          ...connection,
          path: `/api/host-account${route}`,
          method: body === undefined ? "GET" : "POST",
          agent: false,
          headers: { "content-type": "application/json" },
        },
        (response) => {
          let text = "";
          response.on("data", (chunk) => {
            text += chunk;
          });
          response.on("end", () => resolve({ status: response.statusCode!, body: text }));
        },
      );
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  return { authorization, request };
}

function gateFor(authorization: ReturnType<typeof createHostAccountAuthorization>) {
  const seen: string[] = [];
  const gate = createHostCloudEntitlementGate({
    tier: () => "premium",
    tokens: authorization,
    read: async (token) => {
      seen.push(token);
      return { active: true, source: "addon", validUntil: Date.now() + 3_600_000 };
    },
  });
  return { gate, seen };
}

test("a desktop owner's installed bearer qualifies the add-on gate and clearing revokes it", async () => {
  const { authorization, request } = await mount({ tcp: false });
  const { gate, seen } = gateFor(authorization);

  expect(await gate()).toBe(false);
  expect(seen).toEqual([]);

  const installed = await request("/install", { token: TOKEN, subject: "user-a", hostId: HOST });
  expect(installed.status).toBe(200);
  expect(installed.body).not.toContain(TOKEN);
  expect(await gate()).toBe(true);
  expect(seen).toEqual([TOKEN]);

  const status = await request("/");
  expect(JSON.parse(status.body)).toEqual({ installed: true });
  expect(status.body).not.toContain(TOKEN);

  const cleared = await request("/clear", {});
  expect(cleared.status).toBe(200);
  expect(await gate()).toBe(false);
});

test("a non-IPC peer (remote, app-only, developer or loopback TCP) cannot install, read or clear", async () => {
  const { authorization, request } = await mount({ tcp: true });
  const { gate, seen } = gateFor(authorization);

  for (const [route, body] of [
    ["/install", { token: TOKEN, subject: "user-a", hostId: HOST }],
    ["/clear", {}],
    ["/", undefined],
  ] as const) {
    const result = await request(route, body);
    expect(result.status).toBe(403);
    expect(result.body).not.toContain(TOKEN);
  }
  expect(authorization.current()).toBeNull();
  expect(await gate()).toBe(false);
  expect(seen).toEqual([]);
});

test("an invalid install is refused and installs nothing", async () => {
  const { authorization, request } = await mount({ tcp: false });
  const result = await request("/install", { token: "short", subject: "user-a" });
  expect(result.status).toBe(400);
  expect(authorization.current()).toBeNull();
});
