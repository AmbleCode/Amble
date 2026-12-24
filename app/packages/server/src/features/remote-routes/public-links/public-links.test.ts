import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import http from "node:http";
import net from "node:net";
import express from "express";
import pino from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createScriptProxyMiddleware,
  createScriptProxyUpgradeHandler,
  createServiceProxySubsystem,
  findFreePort,
  ServiceProxyRouteRegistry,
} from "../../../server/service-proxy.js";
import { PublicLinkStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
const home = () => {
  const value = createTempDirSync("amble-public-links-", { cleanup: "manual" });
  homes.push(value);
  return value;
};
afterEach(() => {
  vi.useRealTimers();
  for (const value of homes.splice(0)) removeTempDirSync(value);
});

describe("public link store", () => {
  it("expires each invitation after five minutes while retaining granted access and custom link expiry", () => {
    vi.useFakeTimers();
    const store = new PublicLinkStore(home(), "https://services.example.com");
    const now = Date.now();
    const expiresAt = now + 60 * 60_000;
    const grant = store.enable("w", "dev", expiresAt);
    expect(store.redeem("w", "dev", grant.redemptionToken)).toBe(grant.accessToken);
    const invitation = store.invite("w", "dev");
    const revoked = vi.fn();
    store.onRevoke(revoked);
    vi.advanceTimersByTime(5 * 60_000);
    expect(store.redeem("w", "dev", invitation)).toBeNull();
    expect(store.authorize("w", "dev", grant.accessToken)).toBe(true);
    expect(store.stateFor("w", "dev")).toEqual({ enabled: true, expiresAt });
    expect(revoked).not.toHaveBeenCalled();
    const fresh = store.invite("w", "dev");
    vi.advanceTimersByTime(5 * 60_000 - 1);
    expect(store.redeem("w", "dev", fresh)).toBe(grant.accessToken);
    expect(store.redeem("w", "dev", fresh)).toBeNull();
    store.dispose();
  });

  it("persists the initial invitation deadline across restarts", () => {
    vi.useFakeTimers();
    const dir = home();
    const store = new PublicLinkStore(dir, "https://services.example.com");
    const grant = store.enable("w", "dev");
    store.dispose();
    vi.advanceTimersByTime(5 * 60_000);
    const restarted = new PublicLinkStore(dir, "https://services.example.com");
    expect(restarted.redeem("w", "dev", grant.redemptionToken)).toBeNull();
    expect(restarted.authorize("w", "dev", grant.accessToken)).toBe(true);
    expect(restarted.stateFor("w", "dev")).toEqual({ enabled: true, expiresAt: null });
    restarted.dispose();
  });

  it("refuses undated legacy invitations without removing existing access", () => {
    const dir = home();
    const store = new PublicLinkStore(dir, "https://services.example.com");
    const grant = store.enable("w", "dev");
    store.dispose();
    const file = path.join(dir, "public-service-links.json");
    const legacy = JSON.parse(readFileSync(file, "utf8"));
    delete legacy.links[JSON.stringify(["w", "dev"])].redemptionExpiresAt;
    writeFileSync(file, JSON.stringify(legacy));
    const restarted = new PublicLinkStore(dir, "https://services.example.com");
    expect(restarted.redeem("w", "dev", grant.redemptionToken)).toBeNull();
    expect(restarted.authorize("w", "dev", grant.accessToken)).toBe(true);
    expect(restarted.redeem("w", "dev", restarted.invite("w", "dev"))).toBe(grant.accessToken);
    restarted.dispose();
  });

  it("refuses redemption when the user-selected link expiry is earlier than five minutes", () => {
    vi.useFakeTimers();
    const store = new PublicLinkStore(home(), "https://services.example.com");
    const grant = store.enable("w", "dev", Date.now() + 60_000);
    vi.advanceTimersByTime(60_000);
    expect(store.redeem("w", "dev", grant.redemptionToken)).toBeNull();
    expect(store.authorize("w", "dev", grant.accessToken)).toBe(false);
    store.dispose();
  });

  it("persists default denial, grant, single-use redemption and revocation", () => {
    const dir = home();
    const store = new PublicLinkStore(dir, "https://services.example.com");
    expect(store.enabled("w", "dev")).toBe(false);
    const { accessToken, redemptionToken } = store.enable("w", "dev");
    expect(store.authorize("w", "dev", accessToken)).toBe(true);
    expect(store.redeem("w", "dev", redemptionToken)).toBe(accessToken);
    expect(store.redeem("w", "dev", redemptionToken)).toBeNull();
    const restarted = new PublicLinkStore(dir, "https://services.example.com");
    expect(restarted.authorize("w", "dev", accessToken)).toBe(true);
    expect(
      new PublicLinkStore(dir, "https://other.example.com").authorize("w", "dev", accessToken),
    ).toBe(false);
    restarted.revoke("w", "dev");
    expect(restarted.authorize("w", "dev", accessToken)).toBe(false);
  });

  it("keeps a damaged grant file aside and starts with public access disabled", () => {
    const dir = home();
    const file = path.join(dir, "public-service-links.json");
    writeFileSync(file, "{not-json");
    const store = new PublicLinkStore(dir, "https://services.example.com", {
      recoverCorrupt: true,
    });
    expect(store.recoveredCorrupt).toBe(true);
    expect(store.enabled("w", "dev")).toBe(false);
    expect(existsSync(file)).toBe(false);
    expect(
      readdirSync(dir).some((name) => name.startsWith("public-service-links.json.corrupt-")),
    ).toBe(true);
    store.dispose();
  });

  it("records a one-time inventory without restoring public exposure", () => {
    const dir = home();
    const store = new PublicLinkStore(dir, "https://services.example.com");
    store.observeLegacyService("w", "dev");
    store.finishMigration();
    store.observeLegacyService("w", "new-service");
    expect(new PublicLinkStore(dir, "https://services.example.com").migrationNotice()).toEqual([
      JSON.stringify(["w", "dev"]),
    ]);
    expect(store.enabled("w", "dev")).toBe(false);
  });

  it("bounds the legacy inventory and does not grow after migration finishes", () => {
    const dir = home();
    const store = new PublicLinkStore(dir, "https://services.example.com");
    for (let index = 0; index < 600; index += 1) store.observeLegacyService(`w${index}`, "dev");
    expect(store.migrationNotice()).toHaveLength(512);
    store.finishMigration();
    store.observeLegacyService("late", "dev");
    expect(store.migrationNotice()).toHaveLength(512);
    expect(new PublicLinkStore(dir, "https://services.example.com").migrationPending()).toBe(false);
  });

  it("saves the services seen in one turn together, after the turn", async () => {
    const dir = home();
    const file = path.join(dir, "public-service-links.json");
    const store = new PublicLinkStore(dir, "https://services.example.com");
    store.observeLegacyService("a", "dev");
    store.observeLegacyService("b", "dev");
    expect(existsSync(file)).toBe(false);
    await new Promise((resolve) => setImmediate(resolve));
    expect(JSON.parse(readFileSync(file, "utf8")).previouslyPublic).toHaveLength(2);
    store.dispose();
  });

  it("writes a waiting inventory save when disposed", () => {
    const dir = home();
    const store = new PublicLinkStore(dir, "https://services.example.com");
    store.observeLegacyService("a", "dev");
    store.dispose();
    const reopened = new PublicLinkStore(dir, "https://services.example.com");
    expect(reopened.migrationNotice()).toHaveLength(1);
    expect(reopened.migrationPending()).toBe(true);
  });

  it("logs a failed inventory save, tries again later and leaves the migration pending", async () => {
    const dir = home();
    const file = path.join(dir, "public-service-links.json");
    const store = new PublicLinkStore(dir, "https://services.example.com");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // A directory in the file's place makes the save fail.
    mkdirSync(file);
    store.observeLegacyService("a", "dev");
    await new Promise((resolve) => setImmediate(resolve));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("public-link inventory"));
    expect(store.migrationPending()).toBe(true);
    rmSync(file, { recursive: true });
    store.dispose();
    const reopened = new PublicLinkStore(dir, "https://services.example.com");
    expect(reopened.migrationNotice()).toHaveLength(1);
    expect(reopened.migrationPending()).toBe(true);
    warn.mockRestore();
  });

  it("saves every grant change at once, even with an inventory save waiting", () => {
    const dir = home();
    const reopen = () => new PublicLinkStore(dir, "https://services.example.com");
    const store = reopen();
    store.observeLegacyService("a", "dev");
    const grant = store.enable("w", "dev");
    expect(reopen().authorize("w", "dev", grant.accessToken)).toBe(true);
    expect(reopen().migrationNotice()).toHaveLength(1);
    expect(store.redeem("w", "dev", grant.redemptionToken)).toBe(grant.accessToken);
    expect(reopen().redeem("w", "dev", grant.redemptionToken)).toBeNull();
    const invitation = store.invite("w", "dev");
    expect(reopen().redeem("w", "dev", invitation)).toBe(grant.accessToken);
    store.revoke("w", "dev");
    expect(reopen().hasGrant("w", "dev")).toBe(false);
    store.dispose();
  });

  it("writes the grant file with an owner-only POSIX mode", () => {
    const dir = home();
    const store = new PublicLinkStore(dir, "https://services.example.com");
    store.enable("w", "dev");
    if (process.platform !== "win32")
      expect(statSync(path.join(dir, "public-service-links.json")).mode & 0o777).toBe(0o600);
    store.dispose();
  });

  it("expires a capability and notifies open-upgrade owners", async () => {
    const store = new PublicLinkStore(home(), "https://services.example.com");
    let revoked = 0;
    store.onRevoke(() => {
      revoked++;
    });
    const { accessToken } = store.enable("w", "dev", Date.now() + 20);
    await new Promise((resolve) => setTimeout(resolve, 35));
    expect(store.authorize("w", "dev", accessToken)).toBe(false);
    expect(revoked).toBeGreaterThanOrEqual(1);
    store.dispose();
  });
});

async function fixture() {
  const links = new PublicLinkStore(home(), "https://services.example.com");
  let forwarded = 0;
  const upstreamSockets = new Set<net.Socket>();
  const upstream = http.createServer((req, res) => {
    forwarded++;
    res.end(JSON.stringify(req.headers));
  });
  upstream.on("upgrade", (_req, socket) => {
    forwarded++;
    upstreamSockets.add(socket);
    socket.on("error", () => {});
    socket.on("close", () => upstreamSockets.delete(socket));
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
    );
  });
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const upstreamPort = (upstream.address() as net.AddressInfo).port;
  const proxy = createServiceProxySubsystem({
    logger: pino({ level: "silent" }),
    publicBaseUrl: "https://services.example.com",
    publicLinks: links,
  });
  const route = proxy.registerWorkspaceService({
    workspaceId: "w",
    projectSlug: "repo",
    branchName: "main",
    scriptName: "dev",
    port: upstreamPort,
    publicBaseUrl: "https://services.example.com",
  });
  const app = express();
  app.use(proxy.middleware());
  const daemon = http.createServer(app);
  daemon.on("upgrade", proxy.upgradeHandler({ passthroughUnknown: false }));
  const port = await findFreePort();
  await new Promise<void>((resolve) => daemon.listen(port, "127.0.0.1", resolve));
  return {
    links,
    route,
    port,
    forwarded: () => forwarded,
    close: async () => {
      for (const socket of upstreamSockets) socket.destroy();
      daemon.closeAllConnections();
      await new Promise<void>((resolve) => daemon.close(() => resolve()));
      upstream.closeAllConnections();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    },
  };
}

function request(
  port: number,
  host: string,
  requestPath = "/",
  headers: Record<string, string> = {},
) {
  return new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>(
    (resolve, reject) => {
      http
        .get(
          { host: "127.0.0.1", port, path: requestPath, headers: { host, ...headers } },
          (response) => {
            let body = "";
            response.on("data", (chunk) => {
              body += String(chunk);
            });
            response.on("end", () =>
              resolve({ status: response.statusCode ?? 0, body, headers: response.headers }),
            );
          },
        )
        .on("error", reject);
    },
  );
}

describe("public alias boundary", () => {
  it("defaults to deny, ignores spoofed forwarded headers, redeems once, and strips credentials upstream", async () => {
    const host = await fixture();
    const alias = host.route.publicHostname!;
    try {
      const denied = await request(host.port, alias, "/", {
        "x-forwarded-user": "owner",
        "x-forwarded-proto": "https",
      });
      expect(denied.status).toBe(401);
      expect(denied.body).toContain("PUBLIC_LINK_UNAUTHORIZED");
      expect(host.forwarded()).toBe(0);
      const grant = host.links.enable("w", "dev");
      expect((await request(host.port, alias)).status).toBe(401);
      const redeemed = await request(
        host.port,
        alias,
        `/?amble_public_link=${grant.redemptionToken}`,
      );
      expect(redeemed.status).toBe(303);
      expect(redeemed.headers.location).toBe("/");
      expect(redeemed.headers["set-cookie"]?.[0]).toContain("HttpOnly; Secure; SameSite=Lax");
      expect(
        (await request(host.port, alias, `/?amble_public_link=${grant.redemptionToken}`)).status,
      ).toBe(401);
      const accepted = await request(host.port, alias, "/", {
        cookie: `session=app; amble_public_link=${grant.accessToken}`,
        authorization: "Bearer app-token",
      });
      expect(accepted.status).toBe(200);
      expect(JSON.parse(accepted.body).cookie).toBe("session=app");
      expect(JSON.parse(accepted.body).authorization).toBe("Bearer app-token");
      const header = await request(host.port, alias, "/", {
        authorization: `Bearer ${grant.accessToken}`,
      });
      expect(header.status).toBe(200);
      expect(JSON.parse(header.body)).not.toHaveProperty("authorization");
      host.links.revoke("w", "dev");
      expect(
        (await request(host.port, alias, "/", { authorization: `Bearer ${grant.accessToken}` }))
          .status,
      ).toBe(401);
    } finally {
      await host.close();
    }
  });

  it("rate-limits unauthenticated public attempts per address before forwarding", async () => {
    const host = await fixture();
    const alias = host.route.publicHostname!;
    try {
      for (let attempt = 0; attempt < 60; attempt += 1)
        expect((await request(host.port, alias)).status).toBe(401);
      const limited = await request(host.port, alias);
      expect(limited.status).toBe(429);
      expect(limited.headers["retry-after"]).toBe("60");
      expect(limited.body).toContain("PUBLIC_LINK_RATE_LIMITED");
      expect(host.forwarded()).toBe(0);
    } finally {
      await host.close();
    }
  });

  it("closes an open public WebSocket when its grant is revoked", async () => {
    const host = await fixture();
    const grant = host.links.enable("w", "dev");
    const socket = net.connect({ host: "127.0.0.1", port: host.port });
    try {
      await new Promise<void>((resolve) => socket.once("connect", resolve));
      socket.write(
        `GET /ws HTTP/1.1\r\nHost: ${host.route.publicHostname}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nAuthorization: Bearer ${grant.accessToken}\r\n\r\n`,
      );
      const response = await new Promise<string>((resolve) =>
        socket.once("data", (chunk) => resolve(String(chunk))),
      );
      expect(response).toContain("101 Switching Protocols");
      const closed = new Promise<void>((resolve) => socket.once("close", () => resolve()));
      host.links.revoke("w", "dev");
      await closed;
    } finally {
      socket.destroy();
      await host.close();
    }
  });
});

async function policyFixture(
  options: {
    localAliasesRequireGrant?: boolean;
    publicOnly?: boolean;
  } = {},
) {
  const links = new PublicLinkStore(home(), "https://services.example.com");
  let forwarded = 0;
  const upstream = http.createServer((_req, res) => {
    forwarded++;
    res.end("UPSTREAM_OK");
  });
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const upstreamPort = (upstream.address() as net.AddressInfo).port;
  const registry = new ServiceProxyRouteRegistry("https://services.example.com", links);
  const route = registry.registerWorkspaceService({
    workspaceId: "w",
    projectSlug: "repo",
    branchName: "main",
    scriptName: "dev",
    port: upstreamPort,
    publicBaseUrl: "https://services.example.com",
  });
  let daemonHits = 0;
  const app = express();
  app.set("trust proxy", "loopback");
  app.use(
    createScriptProxyMiddleware({
      routeStore: registry,
      logger: pino({ level: "silent" }),
      localAliasesRequireGrant: options.localAliasesRequireGrant === true,
      publicOnly: options.publicOnly === true,
    }),
  );
  app.get("/api/status", (_req, res) => {
    daemonHits++;
    res.json({ status: "daemon" });
  });
  app.use((_req, res) => res.status(404).send("404"));
  const daemon = http.createServer(app);
  daemon.on(
    "upgrade",
    createScriptProxyUpgradeHandler({
      routeStore: registry,
      logger: pino({ level: "silent" }),
      passthroughUnknown: false,
      localAliasesRequireGrant: options.localAliasesRequireGrant === true,
      publicOnly: options.publicOnly === true,
    }),
  );
  const port = await findFreePort();
  await new Promise<void>((resolve) => daemon.listen(port, "127.0.0.1", resolve));
  return {
    links,
    route,
    port,
    forwarded: () => forwarded,
    daemonHits: () => daemonHits,
    close: async () => {
      daemon.closeAllConnections();
      await new Promise<void>((resolve) => daemon.close(() => resolve()));
      upstream.closeAllConnections();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    },
  };
}

function rawRequest(port: number, text: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    let response = "";
    socket.on("data", (chunk) => {
      response += String(chunk);
    });
    socket.on("end", () => resolve(response));
    socket.on("error", reject);
    socket.once("connect", () => socket.write(text));
  });
}

describe("public listener trust policy", () => {
  it("the dedicated listener refuses the review's local-alias curl and daemon Host", async () => {
    const links = new PublicLinkStore(home(), "https://services.example.com");
    const upstream = http.createServer((_req, res) => res.end("UPSTREAM_OK"));
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const upstreamPort = (upstream.address() as net.AddressInfo).port;
    const proxy = createServiceProxySubsystem({
      logger: pino({ level: "silent" }),
      publicBaseUrl: "https://services.example.com",
      publicLinks: links,
    });
    const route = proxy.registerWorkspaceService({
      workspaceId: "w",
      projectSlug: "repo",
      branchName: "main",
      scriptName: "dev",
      port: upstreamPort,
      publicBaseUrl: "https://services.example.com",
    });
    const port = await findFreePort();
    await proxy.startStandalone({
      listenTarget: { type: "tcp", host: "127.0.0.1", port },
    });
    try {
      // curl -H 'Host: dev--repo.localhost' https://ambleapps.example.com/
      expect((await request(port, route.hostname!)).status).toBe(401);
      // curl -H 'Host: localhost' https://ambleapps.example.com/api/status
      expect((await request(port, "localhost", "/api/status")).status).toBe(404);
      expect((await request(port, route.publicHostname!)).status).toBe(401);
    } finally {
      await proxy.stopStandalone();
      upstream.closeAllConnections();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
      links.dispose();
    }
  });

  it("requires a grant for a .localhost alias on a public listener, even from loopback", async () => {
    const host = await policyFixture({ localAliasesRequireGrant: true });
    try {
      expect((await request(host.port, host.route.hostname!)).status).toBe(401);
      expect(host.forwarded()).toBe(0);
      const grant = host.links.enable("w", "dev");
      expect(
        (
          await request(host.port, host.route.hostname!, "/", {
            authorization: `Bearer ${grant.accessToken}`,
          })
        ).status,
      ).toBe(200);
      host.links.revoke("w", "dev");
      expect(
        (
          await request(host.port, host.route.hostname!, "/", {
            authorization: `Bearer ${grant.accessToken}`,
          })
        ).status,
      ).toBe(401);
    } finally {
      await host.close();
    }
  });

  it("keeps a daemon-listener local preview while a public base is configured", async () => {
    const host = await policyFixture();
    try {
      // This is the daemon-listener policy (allow), not the public listener.
      expect((await request(host.port, host.route.hostname!)).status).toBe(200);
      expect(host.forwarded()).toBe(1);
    } finally {
      await host.close();
    }
  });

  it("denies local aliases on a dedicated listener that has no grant store", async () => {
    const upstream = http.createServer((_req, res) => res.end("UPSTREAM_OK"));
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const upstreamPort = (upstream.address() as net.AddressInfo).port;
    const proxy = createServiceProxySubsystem({ logger: pino({ level: "silent" }) });
    const route = proxy.registerWorkspaceService({
      workspaceId: "w",
      projectSlug: "repo",
      branchName: "main",
      scriptName: "dev",
      port: upstreamPort,
    });
    const port = await findFreePort();
    await proxy.startStandalone({ listenTarget: { type: "tcp", host: "127.0.0.1", port } });
    try {
      expect((await request(port, route.hostname!)).status).toBe(403);
    } finally {
      await proxy.stopStandalone();
      upstream.closeAllConnections();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  });

  it("denies a loopback local alias that carries proxy headers", async () => {
    const host = await policyFixture();
    try {
      expect((await request(host.port, host.route.hostname!)).status).toBe(200);
      expect(
        (
          await request(host.port, host.route.hostname!, "/", {
            "x-forwarded-for": "203.0.113.9",
          })
        ).status,
      ).toBe(403);
      expect(host.forwarded()).toBe(1);
    } finally {
      await host.close();
    }
  });

  it("recognizes common CDN client-IP headers and Via on a local alias", async () => {
    const host = await policyFixture();
    try {
      for (const [name, value] of [
        ["fastly-client-ip", "203.0.113.9"],
        ["x-client-ip", "203.0.113.9"],
        ["via", "1.1 proxy.example"],
      ] as const)
        expect(
          (await request(host.port, host.route.hostname!, "/", { [name]: value })).status,
        ).toBe(403);
      expect(host.forwarded()).toBe(0);
    } finally {
      await host.close();
    }
  });

  it("denies a public-listener WebSocket upgrade on a local alias without a grant", async () => {
    const host = await policyFixture({ localAliasesRequireGrant: true });
    const socket = net.connect({ host: "127.0.0.1", port: host.port });
    try {
      await new Promise<void>((resolve) => socket.once("connect", resolve));
      socket.write(
        `GET /ws HTTP/1.1\r\nHost: ${host.route.hostname}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
      );
      const response = await new Promise<string>((resolve) =>
        socket.once("data", (chunk) => resolve(String(chunk))),
      );
      expect(response).toContain("401 Unauthorized");
      expect(host.forwarded()).toBe(0);
    } finally {
      socket.destroy();
      await host.close();
    }
  });

  it("does not let a non-route Host on the public listener reach daemon routes", async () => {
    const host = await policyFixture({ publicOnly: true });
    try {
      const denied = await request(host.port, "localhost", "/api/status");
      expect(denied.status).toBe(404);
      expect(host.daemonHits()).toBe(0);
      const grant = host.links.enable("w", "dev");
      expect(
        (
          await request(host.port, host.route.publicHostname!, "/", {
            authorization: `Bearer ${grant.accessToken}`,
          })
        ).status,
      ).toBe(200);
    } finally {
      await host.close();
    }
  });

  it("rejects absolute-form and protocol-relative request targets", async () => {
    const host = await policyFixture();
    try {
      const absolute = await rawRequest(
        host.port,
        `GET http://evil.example/private HTTP/1.1\r\nHost: ${host.route.hostname}\r\nConnection: close\r\n\r\n`,
      );
      expect(absolute).toContain("400 Bad Request");
      expect(absolute).toContain("BAD_REQUEST_TARGET");
      const protocolRelative = await rawRequest(
        host.port,
        `GET //evil.example/private HTTP/1.1\r\nHost: ${host.route.hostname}\r\nConnection: close\r\n\r\n`,
      );
      expect(protocolRelative).toContain("400 Bad Request");
      expect(host.forwarded()).toBe(0);
    } finally {
      await host.close();
    }
  });

  it("separates rate-limit buckets by the trusted proxy client address", async () => {
    const host = await policyFixture({ localAliasesRequireGrant: true });
    const alias = host.route.publicHostname!;
    try {
      for (let attempt = 0; attempt < 60; attempt += 1)
        expect(
          (
            await request(host.port, alias, "/", {
              "x-forwarded-for": "198.51.100.10",
            })
          ).status,
        ).toBe(401);
      expect(
        (
          await request(host.port, alias, "/", {
            "x-forwarded-for": "198.51.100.10",
          })
        ).status,
      ).toBe(429);
      expect(
        (
          await request(host.port, alias, "/", {
            "x-forwarded-for": "198.51.100.11",
          })
        ).status,
      ).toBe(401);
    } finally {
      await host.close();
    }
  });
});
