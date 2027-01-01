import express from "express";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { Socket } from "node:net";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { BotsNativeMcpAuthority } from "../../agent-session/bots/native-mcp/index.js";
import { admitMcpUrl } from "../mcp-network-admission/index.js";
import { startEgressGuard } from "../../../server/browser-tools/egress-guard.js";
import { PressGuardBook } from "../../browser-access/press-guard/book.js";
import { BrowserPressGuard } from "../../browser-access/press-guard/guard.js";
import { isOwnAgentForAmblePermissions, type OwnAgentFacts } from "./own-agent.js";
import { isOutsideMessageId, OutsideSteering } from "./outside-steering.js";
import { createAmblePermissionsRoutes } from "./routes.js";
import {
  AMBLE_PERMISSIONS_DEFAULT_ON,
  AmblePermissionsStore,
  ambleGatesOff,
  setAmbleGatesOff,
  unlessAmbleOff,
} from "./store.js";

describe("Amble permissions", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await createTempDir("amble-permissions-", { cleanup: "manual" });
  });
  afterEach(async () => {
    setAmbleGatesOff(null);
    await removeTempDir(directory);
  });

  const load = async () => {
    const store = new AmblePermissionsStore(directory);
    await store.load();
    return store;
  };

  it("is off on a new or upgraded install, remembers a choice, and stays on if unreadable", async () => {
    expect(AMBLE_PERMISSIONS_DEFAULT_ON).toBe(false);
    const store = await load();
    expect(store.on).toBe(false);
    await store.set(true);
    expect((await load()).on).toBe(true);
    await writeFile(path.join(directory, "amble-permissions.json"), "{ not json");
    expect((await load()).on).toBe(true);
  });

  it("leaves a provider's hook out only while off, and keeps it when nothing is known", async () => {
    const hook = vi.fn(async () => ({ decision: "block" }));
    const wrapped = unlessAmbleOff(() => "agent-1", hook);
    expect(await wrapped()).toEqual({ decision: "block" });
    setAmbleGatesOff(async () => true);
    expect(await wrapped()).toEqual({});
    setAmbleGatesOff(async () => {
      throw new Error("unknown");
    });
    expect(await wrapped()).toEqual({ decision: "block" });
    expect(await ambleGatesOff(undefined)).toBe(false);
  });

  it("neither looks at nor holds a press while off, and the choices are as before when on", async () => {
    const book = new PressGuardBook(directory);
    await book.load();
    await book.setAsks("send", false);
    const before = book.get();
    let off = true;
    const probe = vi.fn();
    const guard = new BrowserPressGuard({
      book,
      prompts: { ask: async () => null },
      isLive: () => true,
      ambleOff: async () => off,
    });
    const press = {
      agentId: "agent-1",
      requestId: "r",
      command: {
        command: "evaluate" as const,
        args: { browserId: "11111111-1111-4111-8111-111111111111", function: "() => 1" },
      },
      probe,
    };
    expect(await guard.check(press)).toBeNull();
    expect(probe).not.toHaveBeenCalled();
    off = false;
    probe.mockRejectedValue(new Error("unread"));
    expect(await guard.check(press)).toMatchObject({ ok: false });
    expect(book.get()).toEqual(before);
  });

  it("reaches only the owner's own agents, Bots included", () => {
    const child = { labels: { "paseo.parent-agent-id": "shared" } };
    const agents: Record<string, { owner?: never; labels?: Record<string, string> }> = {
      mine: {},
      bot: {},
      shared: {},
      guest: {},
      limited: {},
      member: { owner: { kind: "device", principalId: "team-member" } as never },
      helper: child,
    };
    const facts: OwnAgentFacts = {
      getAgent: (id) => agents[id] ?? null,
      isSharedChat: (id) => id === "shared",
      isGuestTurn: (id) => id === "guest",
      startedByLimitedDevice: (id) => id === "limited",
      isOwnerHeld: () => false,
    };
    for (const id of ["mine", "bot"])
      expect(isOwnAgentForAmblePermissions(facts, id), id).toBe(true);
    for (const id of ["shared", "guest", "limited", "member", "helper", "unknown"])
      expect(isOwnAgentForAmblePermissions(facts, id), id).toBe(false);
  });

  it("keeps a chat someone else steered until the owner speaks to it while idle", async () => {
    const steering = new OutsideSteering(directory);
    await steering.load();
    steering.mark("chat");
    await steering.saved();
    const restarted = new OutsideSteering(directory);
    await restarted.load();
    expect(restarted.has("chat")).toBe(true);
    // The other sender's turn may still be running.
    restarted.ownerSpoke("chat", true);
    expect(restarted.has("chat")).toBe(true);
    restarted.ownerSpoke("chat", false);
    expect(restarted.has("chat")).toBe(false);
    await restarted.saved();
    await writeFile(path.join(directory, "amble-permissions-steered.json"), "{ not json");
    const damaged = new OutsideSteering(directory);
    await damaged.load();
    expect(damaged.has("any chat")).toBe(true);
  });

  it("knows chat apps' and connected services' turns by their message ids", () => {
    for (const id of ["channel-1", "slack-1", "connector-event-1"])
      expect(isOutsideMessageId(id), id).toBe(true);
    for (const id of [undefined, "a-person-typed-this"]) expect(isOutsideMessageId(id)).toBe(false);
  });

  it("refuses a change from anyone but the person at this computer", async () => {
    const store = await load();
    const app = express();
    app.use(express.json());
    app.use("/api/amble-permissions", createAmblePermissionsRoutes({ store }));
    const server = createServer(app);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("fixture");
      const response = await fetch(`http://127.0.0.1:${address.port}/api/amble-permissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer paired-owner" },
        body: JSON.stringify({ on: true }),
      });
      expect(response.status).toBe(403);
      expect(store.on).toBe(false);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("what Amble permissions off also lifts", () => {
  const signal = new AbortController().signal;

  it("lets an MCP address be private or cloud metadata only when lifted", async () => {
    for (const url of ["http://169.254.169.254/x", "http://127.0.0.1:6767/x"]) {
      await expect(admitMcpUrl(url, signal)).rejects.toThrow("MCP_NETWORK_DENIED");
      await expect(admitMcpUrl(url, signal, { unrestricted: true })).resolves.toMatchObject({
        explicit: true,
      });
    }
  });

  it("reads the headless browser's choice at each connection", async () => {
    let open = false;
    const onBlocked = vi.fn();
    const guard = await startEgressGuard({
      lookup: async () => [{ address: "169.254.169.254", family: 4 }],
      connect: () => {
        const upstream = new Socket();
        queueMicrotask(() => upstream.emit("connect"));
        return upstream;
      },
      unrestricted: () => open,
      onBlocked,
    });
    const connect = () =>
      new Promise<number | undefined>((resolve) => {
        const { port } = new URL(guard.proxy.server);
        const request = httpRequest({
          port,
          method: "CONNECT",
          path: "metadata.test:443",
          headers: {
            "proxy-authorization": `Basic ${Buffer.from(
              `${guard.proxy.username}:${guard.proxy.password}`,
            ).toString("base64")}`,
          },
        });
        request.on("connect", (response, socket) => {
          socket.destroy();
          resolve(response.statusCode);
        });
        request.end();
      });
    try {
      expect(await connect()).toBe(403);
      open = true;
      expect(await connect()).toBe(200);
    } finally {
      await guard.close();
    }
  });

  it("keeps a Bot's other servers when lifted, never for a chat app profile", async () => {
    const config = { mcpServers: { mine: {} } } as never;
    const bot = new BotsNativeMcpAuthority(async () => true);
    expect(await bot.prepare("a", config)).toMatchObject({ managed: true, open: false });
    expect(await bot.prepare("a", config, true)).toMatchObject({
      managed: false,
      open: true,
      config,
    });
    const slack = new BotsNativeMcpAuthority(
      async () => true,
      async () => true,
    );
    expect(await slack.prepare("a", config, true)).toMatchObject({ managed: true, open: false });
  });

  it("marks a shared-link guest's message and never overwrites marks it cannot read", async () => {
    expect(isOutsideMessageId("amble-share-123")).toBe(true);
    const directory = await createTempDir("amble-steered-", { cleanup: "manual" });
    try {
      const file = path.join(directory, "amble-permissions-steered.json");
      await writeFile(file, "{ not json");
      const steering = new OutsideSteering(directory);
      await steering.load();
      steering.mark("agent-1");
      await steering.saved();
      expect(steering.has("somebody-else")).toBe(true);
      expect(await readFile(file, "utf8")).toBe("{ not json");
    } finally {
      await removeTempDir(directory);
    }
  });
});
