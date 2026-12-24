import { randomUUID } from "node:crypto";
import path from "node:path";
import http from "node:http";
import express from "express";
import pino from "pino";
import { afterEach, expect, it } from "vitest";
import { createServiceProxySubsystem } from "../../../server/service-proxy.js";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { createPublicLinkOwnerRoutes, createPublicLinkUnavailableRoutes } from "./owner-routes.js";
import { PublicLinkStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

function request(
  options: http.RequestOptions,
  method = "GET",
  body?: string,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        ...options,
        method,
        headers: body
          ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) }
          : {},
      },
      (res) => {
        let content = "";
        res.on("data", (chunk) => {
          content += String(chunk);
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: content }));
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

it("denies TCP before JSON parsing and lets only local IPC change a service grant", async () => {
  const home = createTempDirSync("amble-public-owner-", { cleanup: "manual" });
  homes.push(home);
  const store = new PublicLinkStore(home, "https://services.example.com");
  const proxy = createServiceProxySubsystem({
    logger: pino({ level: "silent" }),
    publicBaseUrl: "https://services.example.com",
    publicLinks: store,
  });
  proxy.registerWorkspaceService({
    workspaceId: "w",
    projectSlug: "repo",
    branchName: "main",
    scriptName: "dev",
    port: 3000,
    publicBaseUrl: "https://services.example.com",
  });
  const app = express();
  app.use("/api/public-links", requirePreviewLocalOwner);
  app.use(express.json());
  app.use("/api/public-links", createPublicLinkOwnerRoutes(store, proxy));
  const tcp = http.createServer(app);
  const ipc = http.createServer(app);
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-public-owner-${randomUUID()}`
      : path.join(home, "owner.sock");
  await Promise.all([
    new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve)),
    new Promise<void>((resolve) => ipc.listen(socketPath, resolve)),
  ]);
  try {
    const port = (tcp.address() as { port: number }).port;
    const denied = await request(
      { hostname: "127.0.0.1", port, path: "/api/public-links" },
      "POST",
      "{bad-json",
    );
    expect(denied.status).toBe(403);
    expect(denied.body).toContain("PREVIEW_LOCAL_OWNER_REQUIRED");
    expect(store.enabled("w", "dev")).toBe(false);

    expect(store.migrationPending()).toBe(true);
    const listed = await request({ socketPath, path: "/api/public-links" });
    expect(listed.status).toBe(200);
    // The owner panel has now been shown the inventory; it stops growing.
    expect(store.migrationPending()).toBe(false);
    const input = JSON.stringify({ action: "enable", workspaceId: "w", scriptName: "dev" });
    const enabled = await request({ socketPath, path: "/api/public-links" }, "POST", input);
    expect(enabled.status).toBe(200);
    expect(JSON.parse(enabled.body).url).toContain("amble_public_link=");
    expect(JSON.parse(enabled.body).authorizationToken).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(store.enabled("w", "dev")).toBe(true);

    // The service stops after the migration finished: its stored grant is still listed, can be
    // copied from the stored public URL, and can be revoked.
    proxy.removeWorkspaceService({ workspaceId: "w", scriptName: "dev" });
    const afterStop = await request({ socketPath, path: "/api/public-links" });
    expect(JSON.parse(afterStop.body).services).toContainEqual(
      expect.objectContaining({ workspaceId: "w", scriptName: "dev" }),
    );
    const copied = await request(
      { socketPath, path: "/api/public-links" },
      "POST",
      JSON.stringify({ action: "copy", workspaceId: "w", scriptName: "dev" }),
    );
    expect(copied.status).toBe(200);
    expect(JSON.parse(copied.body).url).toContain("amble_public_link=");

    const stopped = await request(
      { socketPath, path: "/api/public-links" },
      "POST",
      JSON.stringify({ action: "stop", workspaceId: "w", scriptName: "dev" }),
    );
    expect(stopped.status).toBe(200);
    expect(store.enabled("w", "dev")).toBe(false);
    expect(store.hasGrant("w", "dev")).toBe(false);
  } finally {
    store.dispose();
    tcp.closeAllConnections();
    ipc.closeAllConnections();
    await Promise.all([
      new Promise<void>((resolve) => tcp.close(() => resolve())),
      new Promise<void>((resolve) => ipc.close(() => resolve())),
    ]);
  }
});

it("refuses to enable a service with no route when its inventory entry never reached disk", async () => {
  const home = createTempDirSync("amble-public-owner-", { cleanup: "manual" });
  homes.push(home);
  const before = new PublicLinkStore(home, "https://services.example.com");
  before.observeLegacyService("w", "dev");
  // Read from disk in the same turn, as a restart after a crash would find it.
  const store = new PublicLinkStore(home, "https://services.example.com");
  const proxy = createServiceProxySubsystem({
    logger: pino({ level: "silent" }),
    publicBaseUrl: "https://services.example.com",
    publicLinks: store,
  });
  const app = express();
  app.use(express.json());
  app.use("/api/public-links", createPublicLinkOwnerRoutes(store, proxy));
  const ipc = http.createServer(app);
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-public-owner-${randomUUID()}`
      : path.join(home, "owner.sock");
  await new Promise<void>((resolve) => ipc.listen(socketPath, resolve));
  try {
    const response = await request(
      { socketPath, path: "/api/public-links" },
      "POST",
      JSON.stringify({ action: "enable", workspaceId: "w", scriptName: "dev" }),
    );
    expect(response.status).toBe(404);
    expect(store.hasGrant("w", "dev")).toBe(false);
  } finally {
    await new Promise<void>((resolve) => ipc.close(() => resolve()));
    before.dispose();
  }
});

it("answers the owner on a computer with no public address instead of a 404", async () => {
  const home = createTempDirSync("amble-public-unset-", { cleanup: "manual" });
  homes.push(home);
  const app = express();
  app.use("/api/public-links", createPublicLinkUnavailableRoutes(null));
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-public-unset-${randomUUID()}`
      : path.join(home, "owner.sock");
  const ipc = http.createServer(app);
  await new Promise<void>((resolve) => ipc.listen(socketPath, resolve));
  try {
    const read = await request({ socketPath, path: "/api/public-links" });
    expect(read.status).toBe(200);
    expect(JSON.parse(read.body)).toEqual({
      services: [],
      previouslyPublic: [],
      disabledReason: "public_address_not_set",
    });
  } finally {
    await new Promise((resolve) => ipc.close(resolve));
  }
});
