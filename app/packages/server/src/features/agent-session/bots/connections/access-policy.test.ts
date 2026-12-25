import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import {
  BotAccessResultSchema,
  BotConnectionsSessionRequestSchema,
  BotConnectionsSessionResponseSchema,
  type BotAccessSnapshot,
  type BotConnectionAction,
  type BotConnectionTarget,
} from "@getpaseo/protocol/bot-connections";
import {
  BotsConnectionsService,
  FileBotsAccessPolicyPersistence,
  type BotsConnectionsAccess,
  type BotsConnectionsPersistence,
  type BotsConnectionsPorts,
} from "./index.js";
import { BotsStandingAnswers } from "./standing.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const target = { agentId: "agent", workspaceId: "workspace", dotId: "dot" };
const services: BotsConnectionsService[] = [];
const directories: string[] = [];
afterEach(async () => {
  for (const service of services.splice(0)) service.dispose();
  for (const directory of directories.splice(0)) await removeTempDir(directory);
});

function fixture(options: { policy?: BotsConnectionsPorts["accessPolicy"] } = {}) {
  let state: unknown = null;
  let policy: unknown = null;
  const reservations = new Map<string, BotConnectionTarget>();
  let authorized = true;
  const registry: Record<string, McpServerConfig> = {
    mail: {
      type: "http",
      url: "https://example.test/mcp",
      headers: { Authorization: "Bearer HOST_ONLY_SECRET" },
    },
  };
  const persistence: BotsConnectionsPersistence = {
    load: vi.fn(async () => structuredClone(state)),
    save: vi.fn(async (_owner, value) => {
      state = structuredClone(value);
    }),
    loadReservation: vi.fn(async (_owner, agentId) =>
      structuredClone(reservations.get(agentId) ?? null),
    ),
    reserve: vi.fn(async (_owner, value) => {
      reservations.set(value.agentId, structuredClone(value));
    }),
  };
  const accessPolicy = options.policy ?? {
    load: vi.fn(async () => structuredClone(policy)),
    save: vi.fn(async (_owner: string, value: unknown) => {
      policy = structuredClone(value);
    }),
  };
  const schema = {
    type: "object",
    properties: { recipient: { type: "string" } },
    required: ["recipient"],
    additionalProperties: false,
  };
  const call = vi.fn<NonNullable<BotsConnectionsPorts["call"]>>(async () => ({
    text: "done",
    isError: false,
    truncated: false,
  }));
  const readResource = vi.fn<NonNullable<BotsConnectionsPorts["readResource"]>>(async () => ({
    text: "note",
    isError: false,
    truncated: false,
  }));
  const cancel = vi.fn(async () => {});
  const review = vi.fn(async () => ({ verdict: "approve" as const }));
  let answers: unknown = null;
  const standing = new BotsStandingAnswers({
    load: async () => structuredClone(answers),
    save: async (value) => {
      answers = structuredClone(value);
    },
  });
  const ports: BotsConnectionsPorts = {
    persistence,
    accessPolicy,
    registrySnapshot: () => ({ revision: "registry-1", servers: registry }),
    authorizeAgent: async (id) => authorized && id === target.agentId,
    getBinding: async () => ({ ...target, revision: 1, spaceIds: ["space"] }),
    nativeMcpSuppressed: () => true,
    prelaunchMcpQualified: async () => true,
    cancelAgentRun: cancel,
    discover: async () => ({
      tools: [
        { name: "send", description: "Sends a message", inputSchema: schema },
        { name: "tag", description: "Adds a tag", inputSchema: schema },
      ],
      resources: [{ uri: "notes://today", name: "Today" }],
      partial: false,
    }),
    call,
    readResource,
    standing,
    reviewer: {
      review,
      noteOwnerAnswer: async () => {},
    } as unknown as BotsConnectionsPorts["reviewer"],
  };
  const service = new BotsConnectionsService(ports);
  services.push(service);
  const owner: BotsConnectionsAccess = {
    ownerId: "owner",
    callerId: "local-owner",
    actor: "owner",
    authorize: async () => authorized,
  };
  const agent: BotsConnectionsAccess = {
    ownerId: "owner",
    callerId: "agent",
    actor: "agent",
    agentId: "agent",
    authorize: async () => authorized,
  };
  const run = (request: Record<string, unknown>, access = owner) =>
    service.execute(access, { ...request, target });
  async function read(): Promise<BotAccessSnapshot> {
    const result = await service.botAccess(owner, { action: "access_read" });
    return BotAccessResultSchema.parse(result).access;
  }
  async function change(request: Record<string, unknown>) {
    const result = await service.botAccess(owner, {
      ...request,
      expectedRevision: (await read()).revision,
    });
    return result.access;
  }
  /** One enrolled Bot conversation, connections allowed, `tag` no longer asking first. */
  async function ready() {
    await service.reserveManagedAgent(
      { ...owner, actor: "owner", authorizePreparedWorkspace: async () => true },
      target,
    );
    await service.enrollManagedAgent(owner, {
      ...target,
      pageBindingRevision: 1,
      connectedApps: true,
    });
    await run({ action: "set_global", expectedRevision: 0, enabled: true });
    await run({ action: "refresh_catalog", serverName: "mail", expectedRevision: 0 });
    await run({ action: "set_server", serverName: "mail", expectedRevision: 1, enabled: true });
    await run({
      action: "set_tool",
      serverName: "mail",
      toolName: "tag",
      expectedRevision: 2,
      enabled: true,
      requiresApproval: false,
    });
    await run({
      action: "set_resource",
      serverName: "mail",
      uri: "notes://today",
      expectedRevision: 3,
      enabled: true,
    });
  }
  async function catalog() {
    const result = await run({ action: "read_catalog", serverName: "mail" }, agent);
    if (result.type !== "catalog") throw new Error("not catalog");
    return result.catalog;
  }
  async function prepare(toolName = "tag", recipient = "a@example.test") {
    const current = await catalog();
    const result = await run(
      {
        action: "prepare_action",
        serverName: "mail",
        toolName,
        expectedCatalogRevision: current.revision,
        expectedConfigRevision: current.configRevision,
        arguments: { recipient },
      },
      agent,
    );
    if (result.type !== "action") throw new Error("not action");
    return result.action;
  }
  async function prepareResource() {
    const current = await catalog();
    const result = await run(
      {
        action: "prepare_resource",
        serverName: "mail",
        uri: "notes://today",
        expectedCatalogRevision: current.revision,
        expectedConfigRevision: current.configRevision,
      },
      agent,
    );
    if (result.type !== "action") throw new Error("not action");
    return result.action;
  }
  const runAction = (action: BotConnectionAction) =>
    run({ action: "run_action", actionId: action.id, expectedDigest: action.digest }, agent);
  const approve = (action: BotConnectionAction, answer?: "once" | "always") =>
    run({
      action: "decide_action",
      actionId: action.id,
      expectedDigest: action.digest,
      decision: "approve",
      ...(answer ? { answer } : {}),
    });
  return {
    service,
    owner,
    agent,
    registry,
    call,
    readResource,
    cancel,
    review,
    standing,
    run,
    read,
    change,
    ready,
    catalog,
    prepare,
    prepareResource,
    runAction,
    approve,
    revoke: () => {
      authorized = false;
    },
  };
}

describe("Bot connection settings for a computer", () => {
  it("keeps current behaviour until the Owner changes something", async () => {
    const bots = fixture();
    expect((await bots.read()).host.mode).toBe("off");
    await bots.ready();
    const snapshot = await bots.read();
    expect(snapshot.host.mode).toBe("allowed");
    expect(snapshot.connections).toEqual([
      { name: "mail", transport: "http", supported: true, allowed: true },
    ]);
    expect(snapshot.bots).toEqual([
      { dotId: "dot", mode: "allowed", connections: [{ name: "mail", enabled: true }] },
    ]);
    const action = await bots.prepare();
    expect(action.requiresApproval).toBe(false);
    await expect(bots.runAction(action)).resolves.toMatchObject({
      type: "action",
      action: { status: "result" },
    });
    expect(JSON.stringify(snapshot)).not.toContain("HOST_ONLY_SECRET");
    expect(JSON.stringify(snapshot)).not.toContain("example.test");
  });

  it("refuses every Bot connection when the computer is off", async () => {
    const bots = fixture();
    await bots.ready();
    const prepared = await bots.prepare();
    expect((await bots.change({ action: "access_set_host", mode: "off" })).host.mode).toBe("off");
    await expect(bots.catalog()).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(bots.runAction(prepared)).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(bots.approve(prepared)).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    expect(bots.call).not.toHaveBeenCalled();
    expect(bots.cancel).toHaveBeenCalledWith("agent");
  });

  it("holds every tool and resource read for the Owner under ask every time", async () => {
    const bots = fixture();
    await bots.ready();
    const before = await bots.prepare("tag", "before@example.test");
    await bots.change({ action: "access_set_host", mode: "ask" });
    expect((await bots.read()).host.mode).toBe("ask");
    await expect(bots.runAction(before)).rejects.toThrow("BOT_CONNECTIONS_CHANGED");

    const action = await bots.prepare();
    expect(action).toMatchObject({ requiresApproval: true, status: "pending", answers: ["once"] });
    await expect(bots.runAction(action)).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    expect(bots.review).not.toHaveBeenCalled();
    const resource = await bots.prepareResource();
    expect(resource).toMatchObject({ requiresApproval: true, status: "pending" });
    await expect(bots.runAction(resource)).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    expect(bots.call).not.toHaveBeenCalled();
    expect(bots.readResource).not.toHaveBeenCalled();

    await expect(bots.approve(action)).resolves.toMatchObject({ action: { status: "result" } });
    expect(bots.call).toHaveBeenCalledTimes(1);
    const tool = await bots.run(
      { action: "describe_tool", serverName: "mail", toolName: "tag" },
      bots.agent,
    );
    expect(tool).toMatchObject({ tool: { requiresApproval: true } });
  });

  it("never lets a standing answer or auto-review answer for the Owner under ask", async () => {
    const bots = fixture();
    await bots.ready();
    const first = await bots.prepare("send");
    expect(first.answers).toContain("always");
    await bots.approve(first, "always");
    const allowed = await bots.prepare("send", "b@example.test");
    expect(allowed.status).toBe("ready");

    await bots.change({ action: "access_set_host", mode: "ask" });
    const held = await bots.prepare("send", "c@example.test");
    expect(held).toMatchObject({ status: "pending", answers: ["once"] });
    await expect(bots.runAction(held)).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    await expect(bots.approve(held, "always")).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    expect(bots.review).not.toHaveBeenCalled();
    expect(bots.call).toHaveBeenCalledTimes(1);

    // Turning ask off returns to what the Owner had allowed before; nothing is added.
    await bots.change({ action: "access_set_host", mode: "allowed" });
    expect((await bots.prepare("send", "d@example.test")).status).toBe("ready");
  });

  it("asks every time for a kind the Owner set, over saved answers and Ask first off", async () => {
    const bots = fixture();
    await bots.ready();
    await bots.approve(await bots.prepare("send"), "always");
    expect((await bots.prepare("send", "b@example.test")).status).toBe("ready");
    expect((await bots.prepare("tag")).requiresApproval).toBe(false);

    const set = (kind: "send" | "other", askEveryTime: boolean, access = bots.owner) =>
      bots.service.botAccess(access, { action: "access_set_kind", kind, askEveryTime });
    // An agent cannot change what asks, so it cannot lift an ask it is waiting on.
    await expect(set("send", true, bots.agent)).rejects.toThrow("BOT_CONNECTIONS_DENIED");

    expect(await set("send", true)).toEqual({ type: "bot-ask-kinds", askEveryTime: ["send"] });
    const held = await bots.prepare("send", "c@example.test");
    expect(held).toMatchObject({ status: "pending", answers: ["once"] });
    await expect(bots.runAction(held)).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    await expect(bots.approve(held, "always")).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    expect((await bots.prepare("tag", "other@example.test")).requiresApproval).toBe(false);

    await set("other", true);
    expect((await bots.prepare("tag", "d@example.test")).status).toBe("pending");
    expect((await bots.catalog()).tools.every((tool) => tool.requiresApproval)).toBe(true);
    expect(bots.review).not.toHaveBeenCalled();

    // Turning a switch off returns to the built-in behaviour and no further.
    await set("send", false);
    await set("other", false);
    expect(await bots.service.botAccess(bots.owner, { action: "access_read_kinds" })).toMatchObject(
      { askEveryTime: [] },
    );
    expect((await bots.prepare("send", "e@example.test")).status).toBe("ready");
    expect((await bots.prepare("tag", "f@example.test")).requiresApproval).toBe(false);
  });

  it("applies one Bot's ask setting and can only tighten under the computer setting", async () => {
    const bots = fixture();
    await bots.ready();
    const asked = await bots.change({ action: "access_set_bot", dotId: "dot", mode: "ask" });
    expect(asked.bots[0]).toMatchObject({ dotId: "dot", mode: "ask" });
    expect(asked.host.mode).toBe("allowed");
    expect((await bots.prepare()).requiresApproval).toBe(true);

    await bots.change({ action: "access_set_host", mode: "ask" });
    await bots.change({ action: "access_set_bot", dotId: "dot", mode: "allowed" });
    expect((await bots.prepare("tag", "still@example.test")).requiresApproval).toBe(true);
  });

  it("turns one Bot off without changing the computer, and the computer cannot raise it", async () => {
    const bots = fixture();
    await bots.ready();
    const off = await bots.change({ action: "access_set_bot", dotId: "dot", mode: "off" });
    expect(off.bots[0]).toMatchObject({ mode: "off" });
    await bots.change({ action: "access_set_host", mode: "off" });
    await bots.change({ action: "access_set_host", mode: "allowed" });
    expect((await bots.read()).bots[0]).toMatchObject({ mode: "off" });
    await expect(bots.catalog()).rejects.toThrow("BOT_CONNECTIONS_DENIED");
  });

  it("refuses a connection the Owner blocked for every Bot", async () => {
    const bots = fixture();
    await bots.ready();
    const prepared = await bots.prepare();
    const current = await bots.catalog();
    const source = await bots.service.captureMonitorSource(bots.owner, {
      action: "capture_monitor_source",
      target,
      serverName: "mail",
      operation: { kind: "resource", uri: "notes://today" },
      expectedCatalogRevision: current.revision,
      expectedConfigRevision: current.configRevision,
      expiresAt: Date.now() + 60_000,
    });
    const blocked = await bots.change({
      action: "access_set_host_server",
      serverName: "mail",
      allowed: false,
    });
    expect(blocked.connections[0]).toMatchObject({ name: "mail", allowed: false });

    await expect(bots.catalog()).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(bots.runAction(prepared)).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(bots.approve(prepared)).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(
      bots.run(
        {
          action: "prepare_action",
          serverName: "mail",
          toolName: "tag",
          expectedCatalogRevision: current.revision,
          expectedConfigRevision: current.configRevision,
          arguments: { recipient: "x@example.test" },
        },
        bots.agent,
      ),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(bots.service.validateMonitorSources(bots.owner, [source])).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
    const visible = await bots.run({ action: "snapshot" }, bots.agent);
    expect(visible).toMatchObject({ snapshot: { servers: [] } });
    expect(bots.call).not.toHaveBeenCalled();

    await bots.change({ action: "access_set_host_server", serverName: "mail", allowed: true });
    await expect(bots.catalog()).resolves.toMatchObject({ serverName: "mail" });
  });

  it.each([
    { action: "access_set_host", mode: "ask" },
    { action: "access_set_bot", dotId: "dot", mode: "ask" },
  ])("reads nothing unattended for a Bot's memory under $action ask", async (ask) => {
    const bots = fixture();
    await bots.ready();
    const capture = async () => {
      const current = await bots.catalog();
      return bots.service.captureMonitorSource(bots.owner, {
        action: "capture_monitor_source",
        target,
        serverName: "mail",
        operation: { kind: "resource", uri: "notes://today" },
        expectedCatalogRevision: current.revision,
        expectedConfigRevision: current.configRevision,
        expiresAt: Date.now() + 60_000,
      });
    };
    await expect(bots.service.readOwnerSource(bots.owner, await capture())).resolves.toMatchObject({
      text: "note",
    });

    await bots.change(ask);
    // Reviewed after the change, so the setting is the only thing left to refuse it.
    const source = await capture();
    await expect(bots.service.assertOwnerReadSource(bots.owner, source)).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
    await expect(bots.service.readOwnerSource(bots.owner, source)).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
    expect(bots.readResource).toHaveBeenCalledTimes(1);

    await bots.change({ ...ask, mode: "allowed" });
    await expect(bots.service.readOwnerSource(bots.owner, source)).resolves.toMatchObject({
      text: "note",
    });
  });

  it.each([
    { action: "access_set_host", mode: "off" },
    { action: "access_set_host_server", serverName: "mail", allowed: false },
  ])("reads nothing unattended for a Bot's memory after $action", async (limit) => {
    const bots = fixture();
    await bots.ready();
    const current = await bots.catalog();
    const source = await bots.service.captureMonitorSource(bots.owner, {
      action: "capture_monitor_source",
      target,
      serverName: "mail",
      operation: { kind: "resource", uri: "notes://today" },
      expectedCatalogRevision: current.revision,
      expectedConfigRevision: current.configRevision,
      expiresAt: Date.now() + 60_000,
    });
    await bots.change(limit);
    await expect(bots.service.readOwnerSource(bots.owner, source)).rejects.toThrow(
      /BOT_CONNECTIONS_(DENIED|CHANGED)/,
    );
    expect(bots.readResource).not.toHaveBeenCalled();
  });

  it("turns one connection off for one Bot through the Bot's existing grant", async () => {
    const bots = fixture();
    await bots.ready();
    const off = await bots.change({
      action: "access_set_bot_server",
      dotId: "dot",
      serverName: "mail",
      enabled: false,
    });
    expect(off.bots[0]?.connections).toEqual([{ name: "mail", enabled: false }]);
    await expect(bots.prepare()).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    const snapshot = await bots.run({ action: "snapshot" });
    expect(snapshot).toMatchObject({ snapshot: { servers: [{ enabled: false }] } });
  });

  it("does not create a grant for a connection the Bot never set up", async () => {
    const bots = fixture();
    await expect(
      bots.change({
        action: "access_set_bot_server",
        dotId: "dot",
        serverName: "mail",
        enabled: true,
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_UNAVAILABLE");
  });

  it("is the Owner's alone", async () => {
    const bots = fixture();
    await bots.ready();
    await expect(bots.service.botAccess(bots.agent, { action: "access_read" })).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
    await expect(
      bots.service.botAccess(bots.agent, {
        action: "access_set_host",
        mode: "allowed",
        expectedRevision: (await bots.read()).revision,
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    // An agent cannot reach these actions through its ordinary connection requests either.
    await expect(
      bots.service.execute(bots.agent, { action: "access_read" } as never),
    ).rejects.toThrow("BOT_CONNECTIONS_INVALID");
    bots.revoke();
    await expect(bots.service.botAccess(bots.owner, { action: "access_read" })).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
  });

  it("refuses a change made against an older view", async () => {
    const bots = fixture();
    await bots.ready();
    const { revision } = await bots.read();
    await bots.change({ action: "access_set_host", mode: "ask" });
    await expect(
      bots.service.botAccess(bots.owner, {
        action: "access_set_host",
        mode: "allowed",
        expectedRevision: revision,
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
    expect((await bots.read()).host.mode).toBe("ask");
  });

  it("stops connection use when the saved settings cannot be read", async () => {
    const directory = await createTempDir("amble-bot-access-", { cleanup: "manual" });
    directories.push(directory);
    const bots = fixture({ policy: new FileBotsAccessPolicyPersistence(directory) });
    await bots.ready();
    await bots.change({ action: "access_set_host", mode: "ask" });
    const [file] = await import("node:fs/promises").then((fs) => fs.readdir(directory));
    expect(JSON.parse(await readFile(path.join(directory, file!), "utf8"))).toMatchObject({
      version: 1,
      askEveryTime: true,
    });
    await writeFile(path.join(directory, file!), "{broken", "utf8");
    await expect(bots.catalog()).rejects.toThrow("BOT_CONNECTIONS_UNAVAILABLE");
    await expect(bots.service.botAccess(bots.owner, { action: "access_read" })).rejects.toThrow(
      "BOT_CONNECTIONS_UNAVAILABLE",
    );
  });

  it("rides the existing connections messages without changing them", () => {
    const request = BotConnectionsSessionRequestSchema.parse({
      type: "bot.connections.request",
      requestId: "r1",
      request: { action: "access_read" },
    });
    expect(request.request).toEqual({ action: "access_read" });
    expect(
      BotConnectionsSessionRequestSchema.safeParse({
        type: "bot.connections.request",
        requestId: "r2",
        request: { action: "snapshot", target },
      }).success,
    ).toBe(true);
    expect(
      BotConnectionsSessionResponseSchema.safeParse({
        type: "bot.connections.response",
        payload: {
          requestId: "r1",
          result: {
            type: "bot-access",
            access: {
              revision: "a".repeat(64),
              host: { mode: "off" },
              connections: [],
              bots: [],
            },
          },
          error: null,
        },
      }).success,
    ).toBe(true);
  });
});
