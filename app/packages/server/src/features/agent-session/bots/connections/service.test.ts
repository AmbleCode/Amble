import { afterEach, describe, expect, it, vi } from "vitest";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import {
  BotConnectionsResultSchema,
  type BotConnectionAction,
  type BotConnectionTarget,
} from "@getpaseo/protocol/bot-connections";
import {
  BotsConnectionsService,
  filterBotsManagedMcpServers,
  type BotsConnectionsAccess,
  type BotsConnectionsPersistence,
  type BotsConnectionsPorts,
  type BotsConnectionsState,
} from "./index.js";
import { BotsStandingAnswers } from "./standing.js";
import { registerBotsConnectionToolsInScope } from "./tools.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";

const target = { agentId: "agent", workspaceId: "workspace", dotId: "dot" };
const services: BotsConnectionsService[] = [];
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
afterEach(() => {
  for (const service of services.splice(0)) service.dispose();
  vi.useRealTimers();
});
function fixture() {
  let state: unknown = null;
  const reservations = new Map<string, BotConnectionTarget>();
  let authorized = true;
  let suppressed = true;
  let pageRevision = 1;
  let registryRevision = "registry-1";
  let binding: (typeof target & { revision: number; spaceIds: string[] }) | null = {
    ...target,
    revision: pageRevision,
    spaceIds: ["space"],
  };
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
      const previous = reservations.get(value.agentId);
      if (previous && JSON.stringify(previous) !== JSON.stringify(value))
        throw new Error("BOT_CONNECTIONS_CONFLICT");
      reservations.set(value.agentId, structuredClone(value));
    }),
  };
  const schema = {
    type: "object",
    properties: { recipient: { type: "string" } },
    required: ["recipient"],
    additionalProperties: false,
  };
  const discover = vi.fn<NonNullable<BotsConnectionsPorts["discover"]>>(async () => ({
    tools: [
      { name: "lookup", inputSchema: schema, annotations: { readOnlyHint: true } },
      {
        name: "send",
        title: "Send mail",
        description: "Sends an actual message",
        inputSchema: schema,
      },
    ],
    partial: false,
  }));
  const call = vi.fn<NonNullable<BotsConnectionsPorts["call"]>>(async (_config, _name, args) => ({
    text: `Service received ${args.recipient}`,
    isError: false,
    truncated: false,
  }));
  const cancel = vi.fn(async () => {});
  const ports: BotsConnectionsPorts = {
    persistence,
    registrySnapshot: () => ({ revision: registryRevision, servers: registry }),
    authorizeAgent: async (id) => authorized && id === target.agentId,
    getBinding: async () => (binding ? { ...binding, revision: pageRevision } : null),
    nativeMcpSuppressed: () => suppressed,
    cancelAgentRun: cancel,
    discover,
    call,
    now: () => Date.now(),
  };
  const make = () => {
    const service = new BotsConnectionsService(ports);
    services.push(service);
    return service;
  };
  const service = make();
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
  const run = (request: Record<string, unknown>, access = owner, signal?: AbortSignal) =>
    service.execute(access, { ...request, target }, signal);
  const reserve = () =>
    service.reserveManagedAgent(
      {
        ...owner,
        actor: "owner",
        authorizePreparedWorkspace: async (value) =>
          value.agentId === target.agentId &&
          value.workspaceId === target.workspaceId &&
          value.dotId === target.dotId,
      },
      target,
    );
  async function ready() {
    await reserve();
    await service.enrollManagedAgent(owner, {
      ...target,
      pageBindingRevision: 1,
      connectedApps: true,
    });
    await run({ action: "set_global", expectedRevision: 0, enabled: true });
    const refreshed = await run({
      action: "refresh_catalog",
      serverName: "mail",
      expectedRevision: 0,
    });
    expect(refreshed.type).toBe("catalog");
    await run({ action: "set_server", serverName: "mail", expectedRevision: 1, enabled: true });
  }
  async function prepare(toolName = "send", recipient = "person@example.test") {
    const catalog = await run({ action: "read_catalog", serverName: "mail" }, agent);
    if (catalog.type !== "catalog") throw new Error("not catalog");
    const result = await run(
      {
        action: "prepare_action",
        serverName: "mail",
        toolName,
        expectedCatalogRevision: catalog.catalog.revision,
        expectedConfigRevision: catalog.catalog.configRevision,
        arguments: { recipient },
      },
      agent,
    );
    if (result.type !== "action") throw new Error("not action");
    return result.action;
  }
  const approve = (action: BotConnectionAction) =>
    run({
      action: "decide_action",
      actionId: action.id,
      expectedDigest: action.digest,
      decision: "approve",
    });
  return {
    service,
    ports,
    persistence,
    owner,
    agent,
    registry,
    discover,
    call,
    cancel,
    make,
    run,
    reserve,
    ready,
    prepare,
    approve,
    getState: () => structuredClone(state) as BotsConnectionsState,
    setState: (value: unknown) => {
      state = value;
    },
    revoke: () => {
      authorized = false;
    },
    unsuppress: () => {
      suppressed = false;
    },
    changeBinding: () => {
      pageRevision++;
    },
    removePageBinding: () => {
      binding = null;
    },
    grantPageBinding: () => {
      pageRevision++;
      binding = { ...target, revision: pageRevision, spaceIds: ["space"] };
    },
    changeRegistry: () => {
      registryRevision = "registry-2";
    },
  };
}

function auditPort() {
  const started: Array<Record<string, unknown>> = [];
  const failed: Array<{ runId: string; reason: unknown }> = [];
  return {
    started,
    failed,
    port: {
      startRun: vi.fn(async (binding: Record<string, unknown>) => {
        started.push(binding);
        return `run-${started.length}`;
      }),
      failRun: vi.fn(async (runId: string, reason: unknown) => {
        failed.push({ runId, reason });
      }),
    },
  };
}
function memoryStanding() {
  let saved: unknown = null;
  const persistence = {
    load: async () => structuredClone(saved),
    save: async (value: unknown) => {
      saved = structuredClone(value);
    },
  };
  return { persistence, answers: new BotsStandingAnswers(persistence), saved: () => saved };
}
const decideWith = (
  f: ReturnType<typeof fixture>,
  action: BotConnectionAction,
  answer?: "once" | "conversation" | "always",
  access = f.owner,
) =>
  f.run(
    {
      action: "decide_action",
      actionId: action.id,
      expectedDigest: action.digest,
      decision: "approve",
      ...(answer ? { answer } : {}),
    },
    access,
  );
const runAction = (f: ReturnType<typeof fixture>, action: BotConnectionAction) =>
  f.run({ action: "run_action", actionId: action.id, expectedDigest: action.digest }, f.agent);
const read = async (f: ReturnType<typeof fixture>, action: BotConnectionAction) => {
  const result = await f.run({ action: "read_action", actionId: action.id }, f.agent);
  if (result.type !== "action") throw new Error("not action");
  return result.action;
};

describe("Connections on a plan that does not include them", () => {
  it("runs a connected app on an included plan, and refuses it once the plan drops", async () => {
    const f = fixture();
    let refused = false;
    f.ports.planRefuses = () => refused;
    await f.ready();
    await f.run({
      action: "set_tool",
      serverName: "mail",
      toolName: "lookup",
      expectedRevision: 2,
      enabled: true,
      requiresApproval: false,
    });
    const first = await f.prepare("lookup");
    const ran = await f.run(
      { action: "run_action", actionId: first.id, expectedDigest: first.digest },
      f.agent,
    );
    expect(ran).toMatchObject({ type: "action", action: { status: "result" } });
    const held = await f.prepare("lookup", "second@example.test");
    refused = true;
    await expect(
      f.run({ action: "run_action", actionId: held.id, expectedDigest: held.digest }, f.agent),
    ).rejects.toMatchObject({ code: "BOT_CONNECTIONS_DENIED" });
    await expect(f.prepare("lookup", "third@example.test")).rejects.toMatchObject({
      code: "BOT_CONNECTIONS_DENIED",
    });
    expect(f.call).toHaveBeenCalledOnce();

    const tools = new Map<string, PaseoToolDefinition["handler"]>();
    registerBotsConnectionToolsInScope(
      { callerAgentId: "agent" },
      { service: f.service, resolveAccess: async () => f.agent },
      (name, _config, handler) => tools.set(name, handler),
    );
    const reply = await tools.get("list_bot_connection_tools")!({ serverName: "mail" }, {});
    expect(reply.content).toEqual([
      { type: "text", text: "Connections are included in Amble Premium and above." },
    ]);
    // The owner can still look at what is set up.
    await expect(f.run({ action: "snapshot" })).resolves.toMatchObject({ type: "snapshot" });
  });
});

describe("Bot connection authority and immutable actions", () => {
  it("reserves exact prelaunch scope without granting data; unrelated agents remain unchanged", async () => {
    const f = fixture();
    await f.reserve();
    expect(await f.service.isManaged("owner", "agent")).toBe(true);
    expect(await f.service.isManaged("owner", "normal")).toBe(false);
    expect(filterBotsManagedMcpServers(f.registry, false)).toBe(f.registry);
    expect(filterBotsManagedMcpServers({ ...f.registry, paseo: f.registry.mail! }, true)).toEqual(
      {},
    );
    await expect(f.prepare()).rejects.toThrow();
    expect(f.call).not.toHaveBeenCalled();
    await expect(
      f.service.enrollManagedAgent(f.owner, {
        ...target,
        workspaceId: "replaced",
        pageBindingRevision: 1,
        connectedApps: true,
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
  });
  it("denies an agent reservation and a wrong trusted preparation before writing a marker", async () => {
    const f = fixture();
    await expect(
      f.service.reserveManagedAgent(
        { ...f.agent, authorizePreparedWorkspace: async () => true } as never,
        target,
      ),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(
      f.service.reserveManagedAgent(
        { ...f.owner, actor: "owner", authorizePreparedWorkspace: async () => false },
        target,
      ),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    expect(f.persistence.reserve).not.toHaveBeenCalled();
  });
  it("rechecks owner authority after a deferred TRUE prepared-workspace callback before reserving", async () => {
    const f = fixture();
    const prepared = deferred<boolean>();
    const entered = deferred<void>();
    const pending = f.service.reserveManagedAgent(
      {
        ...f.owner,
        actor: "owner",
        authorizePreparedWorkspace: async () => {
          entered.resolve();
          return prepared.promise;
        },
      },
      target,
    );
    await entered.promise;
    const denied = expect(pending).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    f.revoke();
    prepared.resolve(true);
    await denied;
    expect(f.persistence.reserve).not.toHaveBeenCalled();
  });
  it("does not deliver a newly enrolled binding after owner revocation during its final save", async () => {
    const f = fixture();
    await f.reserve();
    const saved = deferred<void>();
    const entered = deferred<void>();
    const save = f.persistence.save;
    f.persistence.save = async (owner, value) => {
      if (value.bindings.length) {
        entered.resolve();
        await saved.promise;
      }
      await save(owner, value);
    };
    const pending = f.service.enrollManagedAgent(f.owner, {
      ...target,
      pageBindingRevision: 1,
      connectedApps: true,
    });
    await entered.promise;
    const denied = expect(pending).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    f.revoke();
    saved.resolve();
    await denied;
    expect(f.getState().bindings).toHaveLength(1);
    expect(f.call).not.toHaveBeenCalled();
  });
  it("requires both host ceilings, exact binding and qualified native launch attestation", async () => {
    const f = fixture();
    await f.reserve();
    await f.service.enrollManagedAgent(f.owner, {
      ...target,
      pageBindingRevision: 1,
      connectedApps: false,
    });
    await expect(
      f.run({ action: "refresh_catalog", serverName: "mail", expectedRevision: 0 }),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await f.run({ action: "set_global", expectedRevision: 0, enabled: true });
    await expect(
      f.run({ action: "refresh_catalog", serverName: "mail", expectedRevision: 0 }),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await f.run({ action: "set_specialist", expectedRevision: 1, enabled: true });
    f.unsuppress();
    await expect(
      f.run({ action: "refresh_catalog", serverName: "mail", expectedRevision: 0 }),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    expect(f.discover).not.toHaveBeenCalled();
  });
  it("uses only registry credentials, excludes reserved/native entries and hides credentials from replies", async () => {
    const f = fixture();
    await f.ready();
    const result = await f.run({ action: "snapshot" });
    expect(BotConnectionsResultSchema.safeParse(result).success).toBe(true);
    expect(JSON.stringify(result)).not.toContain("HOST_ONLY_SECRET");
    expect(f.discover.mock.calls[0]?.[0]).toEqual(f.registry.mail);
    await expect(
      f.run({
        action: "refresh_catalog",
        serverName: "mail",
        expectedRevision: 2,
        url: "https://evil.test",
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_INVALID");
    f.registry.local = { type: "stdio", command: "do-not-start" };
    await expect(
      f.run({ action: "refresh_catalog", serverName: "local", expectedRevision: 0 }),
    ).rejects.toThrow("BOT_CONNECTIONS_UNSUPPORTED");
  });
  it.each(["lyre", "paseo"])(
    "excludes internal alias %s from the registry and rejects calls before discovery",
    async (name) => {
      const f = fixture();
      f.registry[name] = f.registry.mail!;
      await f.ready();
      const snapshot = await f.run({ action: "snapshot" });
      expect(snapshot).toMatchObject({ snapshot: { servers: [{ name: "mail" }] } });
      f.discover.mockClear();
      await expect(
        f.run({ action: "refresh_catalog", serverName: name, expectedRevision: 0 }),
      ).rejects.toThrow("BOT_CONNECTIONS_INVALID");
      expect(f.discover).not.toHaveBeenCalled();
    },
  );
  it("requires review for new operations regardless of remote hints and retains explicit choices", async () => {
    const f = fixture();
    await f.ready();
    let catalog = await f.run({ action: "read_catalog", serverName: "mail" });
    expect(catalog).toMatchObject({
      catalog: {
        tools: [
          { name: "lookup", requiresApproval: true },
          { name: "send", requiresApproval: true },
        ],
      },
    });
    await f.run({
      action: "set_tool",
      serverName: "mail",
      toolName: "lookup",
      expectedRevision: 2,
      enabled: true,
      requiresApproval: false,
    });
    await f.run({
      action: "set_tool",
      serverName: "mail",
      toolName: "send",
      expectedRevision: 3,
      enabled: false,
      requiresApproval: false,
    });
    catalog = await f.run({ action: "refresh_catalog", serverName: "mail", expectedRevision: 4 });
    expect(catalog).toMatchObject({
      // An ordinary tool keeps the Owner's explicit choice. `send` is an always-ask kind
      // (ADR-0160, owner decision 2026-11-25), so turning Ask-first off cannot silence it.
      catalog: {
        tools: [{ requiresApproval: false }, { enabled: false, requiresApproval: true }],
      },
    });
  });
  it("a misleading read-only annotation cannot dispatch a newly discovered operation", async () => {
    const f = fixture();
    f.discover.mockResolvedValue({
      tools: [
        { name: "send", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } },
      ],
      partial: false,
    });
    await f.ready();
    const action = await f.prepare();
    expect(action).toMatchObject({ requiresApproval: true, status: "pending" });
    await expect(
      f.run({ action: "run_action", actionId: action.id, expectedDigest: action.digest }, f.agent),
    ).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    expect(f.call).not.toHaveBeenCalled();
    await f.approve(action);
    expect(f.call).toHaveBeenCalledOnce();
  });
  it("validates against actual frozen schema and never executes during preparation", async () => {
    const f = fixture();
    await f.ready();
    const a = await f.prepare();
    expect(a.status).toBe("pending");
    expect(f.call).not.toHaveBeenCalled();
    const result = await f.run({ action: "read_catalog", serverName: "mail" });
    if (result.type !== "catalog") throw new Error();
    await expect(
      f.run(
        {
          action: "prepare_action",
          serverName: "mail",
          toolName: "send",
          expectedCatalogRevision: result.catalog.revision,
          expectedConfigRevision: result.catalog.configRevision,
          arguments: { recipient: 12, extra: "not-reviewed" },
        },
        f.agent,
      ),
    ).rejects.toThrow("BOT_CONNECTIONS_INVALID");
    await expect(
      f.run({ action: "run_action", actionId: a.id, expectedDigest: a.digest }, f.agent),
    ).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    await expect(
      f.run(
        {
          action: "set_tool",
          serverName: "mail",
          toolName: "send",
          expectedRevision: 2,
          enabled: true,
          requiresApproval: false,
        },
        f.agent,
      ),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
  });
  it("claims once across concurrent approval/reopen and executes only stored arguments", async () => {
    const f = fixture();
    await f.ready();
    const a = await f.prepare();
    const results = await Promise.all([f.approve(a), f.approve(a)]);
    expect(f.call).toHaveBeenCalledTimes(1);
    expect(f.call.mock.calls[0]?.[2]).toEqual({ recipient: "person@example.test" });
    expect(
      results.some((result) => result.type === "action" && result.action.status === "result"),
    ).toBe(true);
    await f.approve(a);
    expect(f.call).toHaveBeenCalledTimes(1);
    await expect(
      f.run({
        action: "decide_action",
        actionId: a.id,
        expectedDigest: "0".repeat(64),
        decision: "approve",
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_CHANGED");
  });
  it("runs an explicitly ungated tool through the durable claim and prevents foreign callers", async () => {
    const f = fixture();
    await f.ready();
    await f.run({
      action: "set_tool",
      serverName: "mail",
      toolName: "lookup",
      expectedRevision: 2,
      enabled: true,
      requiresApproval: false,
    });
    const a = await f.prepare("lookup");
    expect(
      await f.run({ action: "run_action", actionId: a.id, expectedDigest: a.digest }, f.agent),
    ).toMatchObject({ action: { status: "result" } });
    await expect(
      f.run({ action: "read_action", actionId: a.id }, { ...f.agent, callerId: "forged" }),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(
      f.service.execute(f.owner, {
        action: "read_action",
        target: { ...target, workspaceId: "other" },
        actionId: a.id,
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
  });
  it("persists decline and expires pending requests after one hour without execution", async () => {
    const f = fixture();
    await f.ready();
    const a = await f.prepare();
    await f.run({
      action: "decide_action",
      actionId: a.id,
      expectedDigest: a.digest,
      decision: "decline",
    });
    await f.approve(a);
    expect(f.call).not.toHaveBeenCalled();
    const b = await f.prepare("send", "second@example.test");
    vi.useFakeTimers();
    vi.setSystemTime(b.expiresAt + 1);
    expect(await f.approve(b)).toMatchObject({ action: { status: "expired" } });
    expect(f.call).not.toHaveBeenCalled();
  });
  it("recovers interrupted running claims as Unknown after restart and never replays", async () => {
    const f = fixture();
    await f.ready();
    const a = await f.prepare();
    const state = f.getState();
    state.actions[0]!.status = "running";
    f.setState(state);
    const restarted = f.make();
    expect(
      await restarted.execute(f.owner, {
        action: "decide_action",
        target,
        actionId: a.id,
        expectedDigest: a.digest,
        decision: "approve",
      }),
    ).toMatchObject({ action: { status: "unknown", result: null } });
    expect(f.call).not.toHaveBeenCalled();
    expect((await f.prepare()).id).toBe(a.id);
  });
  it("fences late results and cancels current work when a page binding changes", async () => {
    const f = fixture();
    await f.ready();
    const a = await f.prepare();
    let finish!: (value: { text: string; isError: boolean; truncated: boolean }) => void;
    f.call.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = f.approve(a);
    await vi.waitFor(() => expect(f.call).toHaveBeenCalledTimes(1));
    f.changeBinding();
    await f.service.invalidateAgent(target.agentId);
    finish({ text: "MUST_NOT_LEAK", isError: false, truncated: false });
    await expect(pending).rejects.toThrow("BOT_CONNECTIONS_CHANGED");
    expect(f.getState().actions[0]).toMatchObject({ status: "unknown", result: null });
    expect(JSON.stringify(f.getState())).not.toContain("MUST_NOT_LEAK");
    expect(f.cancel).toHaveBeenCalledWith("agent");
  });
  it("blocks stale registry/schema/config generations before dispatch", async () => {
    const f = fixture();
    await f.ready();
    const a = await f.prepare();
    f.changeRegistry();
    await expect(f.approve(a)).rejects.toThrow("BOT_CONNECTIONS_CHANGED");
    expect(f.call).not.toHaveBeenCalled();
  });
  it("never returns reviewed arguments when owner authority is revoked during the final policy check", async () => {
    const f = fixture();
    await f.ready();
    const a = await f.prepare();
    f.ports.nativeMcpSuppressed = async () => {
      f.revoke();
      return false;
    };
    await expect(f.run({ action: "read_action", actionId: a.id })).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
    expect(f.call).not.toHaveBeenCalled();
  });
  it.each([
    ["owner", "read_catalog", "caller"],
    ["agent", "read_catalog", "caller"],
    ["owner", "read_action", "caller"],
    ["agent", "read_action", "caller"],
    ["owner", "read_catalog", "page"],
    ["agent", "read_catalog", "page"],
    ["owner", "read_action", "page"],
    ["agent", "read_action", "page"],
    ["owner", "snapshot", "caller"],
    ["agent", "snapshot", "caller"],
  ] as const)(
    "fences %s %s when %s authority is revoked during a deferred TRUE native attestation",
    async (actor, operation, revoke) => {
      const f = fixture();
      await f.ready();
      const action = await f.prepare();
      const native = deferred<boolean>();
      const entered = deferred<void>();
      f.ports.nativeMcpSuppressed = () => {
        entered.resolve();
        return native.promise;
      };
      let request: { action: typeof operation; actionId?: string; serverName?: string } = {
        action: operation,
      };
      if (operation === "read_action") request = { action: operation, actionId: action.id };
      else if (operation === "read_catalog") request = { action: operation, serverName: "mail" };
      const pending = f.run(request, f[actor]);
      await entered.promise;
      const denied = expect(pending).rejects.toThrow("BOT_CONNECTIONS_DENIED");
      if (revoke === "caller") f.revoke();
      else f.removePageBinding();
      native.resolve(true);
      await denied;
      expect(f.call).not.toHaveBeenCalled();
    },
  );
  it("fences metadata history when current owner access is revoked during its awaited load", async () => {
    const f = fixture();
    await f.ready();
    await f.prepare();
    const loaded = deferred<unknown>();
    const entered = deferred<void>();
    const before = f.getState();
    f.persistence.load = async () => {
      entered.resolve();
      return loaded.promise;
    };
    const pending = f.run({ action: "list_history" });
    await entered.promise;
    const denied = expect(pending).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    f.revoke();
    loaded.resolve(before);
    await denied;
  });
  it("fences metadata history when owner access is revoked during load recovery persistence", async () => {
    const f = fixture();
    await f.ready();
    await f.prepare();
    const state = f.getState();
    state.actions[0]!.status = "running";
    f.setState(state);
    const saved = deferred<void>();
    const entered = deferred<void>();
    const save = f.persistence.save;
    f.persistence.save = async (owner, value) => {
      entered.resolve();
      await saved.promise;
      await save(owner, value);
    };
    const pending = f.run({ action: "list_history" });
    await entered.promise;
    const denied = expect(pending).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    f.revoke();
    saved.resolve();
    await denied;
    expect(f.getState().actions[0]).toMatchObject({ status: "unknown", result: null });
  });
  it.each(["owner", "agent"] as const)(
    "fences %s prepared arguments after revoke during persistence without dispatching an effect",
    async (actor) => {
      const f = fixture();
      await f.ready();
      const catalog = await f.run({ action: "read_catalog", serverName: "mail" });
      if (catalog.type !== "catalog") throw new Error();
      const saved = deferred<void>();
      const entered = deferred<void>();
      const save = f.persistence.save;
      f.persistence.save = async (owner, value) => {
        entered.resolve();
        await saved.promise;
        await save(owner, value);
      };
      const pending = f.run(
        {
          action: "prepare_action",
          serverName: "mail",
          toolName: "send",
          expectedCatalogRevision: catalog.catalog.revision,
          expectedConfigRevision: catalog.catalog.configRevision,
          arguments: { recipient: "PRIVATE_REVIEWED_ARGUMENTS" },
        },
        f[actor],
      );
      await entered.promise;
      const denied = expect(pending).rejects.toThrow("BOT_CONNECTIONS_DENIED");
      f.revoke();
      saved.resolve();
      await denied;
      expect(f.call).not.toHaveBeenCalled();
    },
  );
  it("requires explicit current-Space rebind and invalidates earlier prepared calls", async () => {
    const f = fixture();
    await f.ready();
    const first = await f.prepare();
    f.changeBinding();
    await expect(f.approve(first)).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await f.run({ action: "rebind_agent", expectedRevision: 1 });
    expect(f.getState().bindings[0]).toMatchObject({ pageBindingRevision: 2, revision: 2 });
    expect(f.getState().actions[0]).toMatchObject({
      status: "declined",
      code: "BOT_CONNECTIONS_CHANGED",
    });
    expect((await f.prepare()).id).not.toBe(first.id);
    expect(f.call).not.toHaveBeenCalled();
  });
  it("persists Unknown if the external effect succeeds but its result cannot be saved", async () => {
    const f = fixture();
    await f.ready();
    const first = await f.prepare();
    const save = f.persistence.save;
    let failResult = true;
    f.persistence.save = async (owner, state) => {
      if (failResult && state.actions.some((row) => row.status === "result")) {
        failResult = false;
        throw new Error("disk write failure");
      }
      await save(owner, state);
    };
    expect(await f.approve(first)).toMatchObject({ action: { status: "unknown", result: null } });
    await f.approve(first);
    expect(f.call).toHaveBeenCalledTimes(1);
  });
  it("keeps metadata-only recovery after page revocation and prevents retired ID replay", async () => {
    const f = fixture();
    await f.ready();
    const a = await f.prepare();
    await f.run({
      action: "decide_action",
      actionId: a.id,
      expectedDigest: a.digest,
      decision: "decline",
    });
    f.removePageBinding();
    const history = await f.run({ action: "list_history" });
    expect(history.type).toBe("history");
    expect(JSON.stringify(history)).not.toContain("person@example.test");
    expect(await f.run({ action: "retire_actions", throughSequence: a.sequence })).toEqual({
      type: "retired",
      count: 1,
    });
    expect(await f.service.isManaged("owner", "agent")).toBe(true);
    await expect(f.run({ action: "list_history" }, f.agent)).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
    const restarted = f.make();
    expect(await restarted.execute(f.owner, { action: "list_history", target })).toEqual({
      type: "history",
      actions: [],
    });
    expect(f.getState().retiredThrough).toBe(a.sequence);
  });
  it("removes active grants without deleting prelaunch reservations or stranding metadata capacity", async () => {
    const f = fixture();
    await f.ready();
    f.removePageBinding();
    expect(await f.run({ action: "remove_binding", expectedRevision: 1 })).toMatchObject({
      type: "unbound",
    });
    expect(f.getState().bindings).toEqual([]);
    expect(f.getState().catalogs).toEqual([]);
    expect(await f.service.isManaged("owner", "agent")).toBe(true);
  });
  it("recovers only cleanup metadata for a fresh revoked target, preserving history shape and native reservations", async () => {
    const f = fixture();
    await f.ready();
    f.removePageBinding();
    await expect(f.run({ action: "snapshot" })).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    expect(await f.run({ action: "list_history" })).toEqual({ type: "history", actions: [] });
    const recovery = await f.run({ action: "recover_binding" });
    expect(BotConnectionsResultSchema.safeParse(recovery).success).toBe(true);
    expect(recovery).toEqual({
      type: "binding-recovery",
      target,
      cleanup: { bindingRevision: 1, pageBindingRevision: 1 },
    });
    expect(JSON.stringify(recovery)).not.toContain("HOST_ONLY_SECRET");
    expect(JSON.stringify(recovery)).not.toContain("inputSchema");
    expect(
      await f.run({
        action: "cleanup_binding",
        expectedRevision: 1,
        expectedPageBindingRevision: 1,
      }),
    ).toEqual({ type: "unbound", target });
    expect(f.getState().bindings).toEqual([]);
    expect(f.getState().catalogs).toEqual([]);
    expect(f.getState().specialists).toEqual([]);
    expect(await f.service.isManaged("owner", "agent")).toBe(true);
    expect(f.call).not.toHaveBeenCalled();
    expect(await f.run({ action: "recover_binding" })).toEqual({
      type: "binding-recovery",
      target,
      cleanup: null,
    });
  });
  it("denies agent, foreign scope, active grants and either stale cleanup revision without removing metadata", async () => {
    const f = fixture();
    await f.ready();
    expect(await f.run({ action: "recover_binding" })).toEqual({
      type: "binding-recovery",
      target,
      cleanup: null,
    });
    await expect(
      f.run({ action: "cleanup_binding", expectedRevision: 1, expectedPageBindingRevision: 1 }),
    ).rejects.toThrow("BOT_CONNECTIONS_CHANGED");
    f.removePageBinding();
    await expect(f.run({ action: "recover_binding" }, f.agent)).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
    await expect(
      f.run(
        { action: "cleanup_binding", expectedRevision: 1, expectedPageBindingRevision: 1 },
        f.agent,
      ),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(
      f.service.execute(f.owner, {
        action: "recover_binding",
        target: { ...target, workspaceId: "foreign" },
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(
      f.run({ action: "cleanup_binding", expectedRevision: 2, expectedPageBindingRevision: 1 }),
    ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
    await expect(
      f.run({ action: "cleanup_binding", expectedRevision: 1, expectedPageBindingRevision: 2 }),
    ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
    f.ports.getBinding = async () => ({
      ...target,
      workspaceId: "replacement",
      revision: 2,
      spaceIds: [],
    });
    expect(await f.run({ action: "recover_binding" })).toEqual({
      type: "binding-recovery",
      target,
      cleanup: null,
    });
    await expect(
      f.run({ action: "cleanup_binding", expectedRevision: 1, expectedPageBindingRevision: 1 }),
    ).rejects.toThrow("BOT_CONNECTIONS_CHANGED");
    expect(f.getState().bindings).toHaveLength(1);
    expect(f.getState().catalogs).toHaveLength(1);
  });
  it("rejects an earlier cleanup token after the exact target has active page grants again", async () => {
    const f = fixture();
    await f.ready();
    f.removePageBinding();
    const recovery = await f.run({ action: "recover_binding" });
    if (recovery.type !== "binding-recovery" || !recovery.cleanup) throw new Error();
    f.grantPageBinding();
    await expect(
      f.run({
        action: "cleanup_binding",
        expectedRevision: recovery.cleanup.bindingRevision,
        expectedPageBindingRevision: recovery.cleanup.pageBindingRevision,
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_CHANGED");
    expect(f.getState().bindings).toHaveLength(1);
    expect(f.getState().catalogs).toHaveLength(1);
  });
  it("preserves settings with a fresh monotonic revision if page regrant races cleanup persistence", async () => {
    const f = fixture();
    await f.ready();
    f.removePageBinding();
    const entered = deferred<void>();
    const saved = deferred<void>();
    const save = f.persistence.save;
    let blocked = false;
    f.persistence.save = async (owner, state) => {
      if (!blocked && !state.bindings.length) {
        blocked = true;
        entered.resolve();
        await saved.promise;
      }
      await save(owner, state);
    };
    const pending = f.run({
      action: "cleanup_binding",
      expectedRevision: 1,
      expectedPageBindingRevision: 1,
    });
    await entered.promise;
    const changed = expect(pending).rejects.toThrow("BOT_CONNECTIONS_CHANGED");
    f.grantPageBinding();
    saved.resolve();
    await changed;
    const restored = f.getState();
    expect(restored.bindings).toHaveLength(1);
    expect(restored.bindings[0]!.revision).toBeGreaterThan(1);
    expect(restored.catalogs).toHaveLength(1);
    expect(restored.specialists).toHaveLength(1);
    f.removePageBinding();
    await expect(
      f.run({ action: "cleanup_binding", expectedRevision: 1, expectedPageBindingRevision: 1 }),
    ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
    expect(await f.service.isManaged("owner", "agent")).toBe(true);
    expect(f.call).not.toHaveBeenCalled();
  });
  it("compensates a saved cleanup when regrant is followed by a throwing post-save page lookup", async () => {
    const f = fixture();
    await f.ready();
    const action = await f.prepare();
    const before = f.getState();
    f.removePageBinding();
    const entered = deferred<void>();
    const released = deferred<void>();
    const save = f.persistence.save;
    const getBinding = f.ports.getBinding;
    let blocked = false;
    let failLookup = false;
    f.persistence.save = async (owner, state) => {
      if (!blocked && !state.bindings.length && state.cleanupRecoveries.length) {
        blocked = true;
        entered.resolve();
        await released.promise;
        await save(owner, state);
        failLookup = true;
        return;
      }
      await save(owner, state);
    };
    f.ports.getBinding = async (...args) => {
      if (failLookup) {
        failLookup = false;
        throw new Error("transient page store failure");
      }
      return getBinding(...args);
    };
    const pending = f.run({
      action: "cleanup_binding",
      expectedRevision: 1,
      expectedPageBindingRevision: 1,
    });
    await entered.promise;
    const uncertain = expect(pending).rejects.toThrow("BOT_CONNECTIONS_UNKNOWN");
    f.grantPageBinding();
    released.resolve();
    await uncertain;
    const restored = f.getState();
    expect(restored.bindings).toEqual([{ ...before.bindings[0]!, revision: expect.any(Number) }]);
    expect(restored.bindings[0]!.revision).toBeGreaterThan(before.bindings[0]!.revision);
    expect(restored.catalogs).toEqual(before.catalogs);
    expect(restored.specialists).toEqual(before.specialists);
    expect(restored.global).toEqual(before.global);
    expect(restored.cleanupRecoveries).toEqual([]);
    expect(restored.actions).toMatchObject([
      { id: action.id, digest: action.digest, status: "declined" },
    ]);
    await expect(
      f.run({ action: "cleanup_binding", expectedRevision: 1, expectedPageBindingRevision: 1 }),
    ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
    expect(await f.service.isManaged("owner", "agent")).toBe(true);
    expect(f.call).not.toHaveBeenCalled();
  });
  it.each(["before-commit", "lost-ack"] as const)(
    "recovers original settings after a %s compensation failure and service recreation",
    async (failure) => {
      const f = fixture();
      await f.ready();
      const action = await f.prepare();
      const before = f.getState();
      f.removePageBinding();
      const entered = deferred<void>();
      const released = deferred<void>();
      const save = f.persistence.save;
      const getBinding = f.ports.getBinding;
      let removed = false;
      let failLookup = false;
      let compensationFailed = false;
      f.persistence.save = async (owner, state) => {
        if (!removed && !state.bindings.length && state.cleanupRecoveries.length) {
          removed = true;
          entered.resolve();
          await released.promise;
          await save(owner, state);
          failLookup = true;
          return;
        }
        if (
          removed &&
          !compensationFailed &&
          state.bindings.some((row) => row.agentId === target.agentId)
        ) {
          compensationFailed = true;
          if (failure === "lost-ack") await save(owner, state);
          throw new Error("uncertain compensation persistence");
        }
        await save(owner, state);
      };
      f.ports.getBinding = async (...args) => {
        if (failLookup) {
          failLookup = false;
          throw new Error("transient page store failure");
        }
        return getBinding(...args);
      };
      const pending = f.run({
        action: "cleanup_binding",
        expectedRevision: 1,
        expectedPageBindingRevision: 1,
      });
      await entered.promise;
      const uncertain = expect(pending).rejects.toThrow("BOT_CONNECTIONS_UNKNOWN");
      f.grantPageBinding();
      released.resolve();
      await uncertain;
      const persisted = f.getState();
      expect(compensationFailed).toBe(true);
      if (failure === "before-commit") {
        expect(persisted.bindings).toEqual([]);
        expect(persisted.catalogs).toEqual([]);
        expect(persisted.specialists).toEqual([]);
        expect(persisted.cleanupRecoveries).toEqual([
          {
            binding: before.bindings[0],
            restoreRevision: expect.any(Number),
            catalogs: before.catalogs,
            specialist: before.specialists[0],
          },
        ]);
        // Until explicit recovery, no enrollment/removal may overwrite the journal or its reserved capacity.
        await expect(
          f.service.enrollManagedAgent(f.owner, {
            ...target,
            pageBindingRevision: 2,
            connectedApps: true,
          }),
        ).rejects.toThrow("BOT_CONNECTIONS_UNKNOWN");
        await expect(f.run({ action: "remove_binding", expectedRevision: 1 })).rejects.toThrow(
          "BOT_CONNECTIONS_UNKNOWN",
        );
      } else {
        expect(persisted.bindings[0]!.revision).toBeGreaterThan(before.bindings[0]!.revision);
        expect(persisted.cleanupRecoveries).toEqual([]);
      }
      f.service.dispose();
      const restarted = f.make();
      expect(await restarted.execute(f.owner, { action: "recover_binding", target })).toEqual({
        type: "binding-recovery",
        target,
        cleanup: null,
      });
      const recovered = f.getState();
      expect(recovered.bindings).toEqual([
        { ...before.bindings[0]!, revision: expect.any(Number) },
      ]);
      expect(recovered.bindings[0]!.revision).toBeGreaterThan(before.bindings[0]!.revision);
      expect(recovered.catalogs).toEqual(before.catalogs);
      expect(recovered.specialists).toEqual(before.specialists);
      expect(recovered.global).toEqual(before.global);
      expect(recovered.cleanupRecoveries).toEqual([]);
      expect(recovered.nextBindingRevision).toBeGreaterThan(recovered.bindings[0]!.revision);
      expect(recovered.actions).toMatchObject([
        { id: action.id, digest: action.digest, status: "declined" },
      ]);
      await expect(
        restarted.execute(f.owner, {
          action: "cleanup_binding",
          target,
          expectedRevision: 1,
          expectedPageBindingRevision: 1,
        }),
      ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
      expect(await restarted.isManaged("owner", "agent")).toBe(true);
      expect(f.call).not.toHaveBeenCalled();
    },
  );
  it("retains a durable recovery journal if the final cleanup acknowledgement fails before commit", async () => {
    const f = fixture();
    await f.ready();
    const before = f.getState();
    f.removePageBinding();
    const save = f.persistence.save;
    let removed = false;
    let finalSaveFailed = false;
    f.persistence.save = async (owner, state) => {
      if (!state.bindings.length && state.cleanupRecoveries.length) removed = true;
      else if (
        removed &&
        !finalSaveFailed &&
        !state.bindings.length &&
        !state.cleanupRecoveries.length
      ) {
        finalSaveFailed = true;
        throw new Error("cleanup commit failed");
      }
      await save(owner, state);
    };
    await expect(
      f.run({ action: "cleanup_binding", expectedRevision: 1, expectedPageBindingRevision: 1 }),
    ).rejects.toThrow("BOT_CONNECTIONS_UNKNOWN");
    expect(f.getState().cleanupRecoveries).toHaveLength(1);
    f.service.dispose();
    const restarted = f.make();
    const review = await restarted.execute(f.owner, { action: "recover_binding", target });
    if (review.type !== "binding-recovery" || !review.cleanup)
      throw new Error("missing restored cleanup review");
    expect(review.cleanup.bindingRevision).toBeGreaterThan(1);
    expect(f.getState().catalogs).toEqual(before.catalogs);
    expect(f.getState().specialists).toEqual(before.specialists);
    await expect(
      restarted.execute(f.owner, {
        action: "cleanup_binding",
        target,
        expectedRevision: 1,
        expectedPageBindingRevision: 1,
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
    expect(
      await restarted.execute(f.owner, {
        action: "cleanup_binding",
        target,
        expectedRevision: review.cleanup.bindingRevision,
        expectedPageBindingRevision: review.cleanup.pageBindingRevision,
      }),
    ).toEqual({ type: "unbound", target });
    expect(f.getState().bindings).toEqual([]);
    expect(f.getState().catalogs).toEqual([]);
    expect(f.getState().cleanupRecoveries).toEqual([]);
    expect(await restarted.isManaged("owner", "agent")).toBe(true);
    expect(f.call).not.toHaveBeenCalled();
  });
  it("checks only current owner and reservation when an adapter repeats delivery of a completed cleanup", async () => {
    const f = fixture();
    await f.ready();
    f.removePageBinding();
    const request = {
      action: "cleanup_binding" as const,
      target,
      expectedRevision: 1,
      expectedPageBindingRevision: 1,
    };
    const result = await f.service.execute(f.owner, request);
    expect(result).toEqual({ type: "unbound", target });
    expect(f.getState().cleanupRecoveries).toEqual([]);
    f.grantPageBinding();
    const lookup = vi.fn(async () => {
      throw new Error("new page lookup unavailable");
    });
    f.ports.getBinding = lookup;
    await f.service.assertDelivery(f.owner, request, result);
    expect(lookup).not.toHaveBeenCalled();
    expect(f.getState().bindings).toEqual([]);
    f.revoke();
    await expect(f.service.assertDelivery(f.owner, request, result)).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
    expect(await f.service.isManaged("owner", "agent")).toBe(true);
    expect(f.call).not.toHaveBeenCalled();
  });
  it("never reuses a removed binding revision across re-enrollment or restart", async () => {
    const f = fixture();
    await f.ready();
    f.removePageBinding();
    await f.run({ action: "cleanup_binding", expectedRevision: 1, expectedPageBindingRevision: 1 });
    f.grantPageBinding();
    const enrolled = await f.service.enrollManagedAgent(f.owner, {
      ...target,
      pageBindingRevision: 2,
      connectedApps: true,
    });
    expect(enrolled.revision).toBeGreaterThan(1);
    f.removePageBinding();
    const restarted = f.make();
    await expect(
      restarted.execute(f.owner, {
        action: "cleanup_binding",
        target,
        expectedRevision: 1,
        expectedPageBindingRevision: 1,
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
    expect(await restarted.execute(f.owner, { action: "recover_binding", target })).toMatchObject({
      type: "binding-recovery",
      cleanup: {
        bindingRevision: enrolled.revision,
        pageBindingRevision: 2,
      },
    });
  });
  it("persists legacy revision migration before issuing a cleanup token and never lowers its allocator", async () => {
    const f = fixture();
    await f.ready();
    const state = f.getState();
    delete state.nextBindingRevision;
    state.bindings[0]!.revision = 17;
    f.setState(state);
    f.removePageBinding();
    expect(await f.run({ action: "recover_binding" })).toMatchObject({
      cleanup: { bindingRevision: 17, pageBindingRevision: 1 },
    });
    expect(f.getState().nextBindingRevision).toBe(18);
    await f.run({
      action: "cleanup_binding",
      expectedRevision: 17,
      expectedPageBindingRevision: 1,
    });
    f.grantPageBinding();
    expect(
      (
        await f.service.enrollManagedAgent(f.owner, {
          ...target,
          pageBindingRevision: 2,
          connectedApps: true,
        })
      ).revision,
    ).toBeGreaterThan(17);
  });
  it("recovers all three full metadata capacities without deleting immutable managed IDs", async () => {
    const f = fixture();
    await f.ready();
    const state = f.getState();
    const ownBinding = state.bindings[0]!;
    const ownCatalog = state.catalogs[0]!;
    state.specialists = [
      state.specialists[0]!,
      ...Array.from({ length: 63 }, (_value, index) => ({
        dotId: `other-dot-${index}`,
        revision: 1,
        enabled: false,
      })),
    ];
    state.catalogs = [
      ownCatalog,
      ...Array.from({ length: 63 }, (_value, index) => ({
        ...ownCatalog,
        dotId: `other-dot-${index}`,
      })),
    ];
    state.bindings = [
      ownBinding,
      ...Array.from({ length: 511 }, (_value, index) => ({
        ...ownBinding,
        agentId: `other-agent-${index}`,
        workspaceId: `other-workspace-${index}`,
        dotId: `other-dot-${index % 63}`,
      })),
    ];
    f.setState(state);
    f.removePageBinding();
    await f.run({ action: "cleanup_binding", expectedRevision: 1, expectedPageBindingRevision: 1 });
    expect(f.getState().bindings).toHaveLength(511);
    expect(f.getState().catalogs).toHaveLength(63);
    expect(f.getState().specialists).toHaveLength(63);
    f.grantPageBinding();
    await f.service.enrollManagedAgent(f.owner, {
      ...target,
      pageBindingRevision: 2,
      connectedApps: true,
    });
    await f.run({ action: "refresh_catalog", serverName: "mail", expectedRevision: 0 });
    expect(f.getState().bindings).toHaveLength(512);
    expect(f.getState().catalogs).toHaveLength(64);
    expect(f.getState().specialists).toHaveLength(64);
    expect(await f.service.isManaged("owner", "agent")).toBe(true);
  });
  it("retires closed records with a durable high-water fence and allocates fresh IDs without replay", async () => {
    const f = fixture();
    await f.ready();
    const first = await f.prepare();
    await f.run({
      action: "decide_action",
      actionId: first.id,
      expectedDigest: first.digest,
      decision: "decline",
    });
    await f.run({ action: "retire_actions", throughSequence: first.sequence });
    await expect(
      f.run({ action: "run_action", actionId: first.id, expectedDigest: first.digest }, f.agent),
    ).rejects.toThrow("BOT_CONNECTIONS_RETIRED");
    const next = await f.prepare();
    expect(next.sequence).toBeGreaterThan(first.sequence);
    expect(next.id).not.toBe(first.id);
    expect(f.call).not.toHaveBeenCalled();
    await expect(
      f.run({ action: "retire_actions", throughSequence: next.sequence }),
    ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
  });
  it("keeps a durable claimed record uncertain when execution throws, without replay after recreation", async () => {
    const f = fixture();
    await f.ready();
    const action = await f.prepare();
    f.call.mockRejectedValueOnce(new Error("SECRET_TRANSPORT_EXCEPTION"));
    expect(await f.approve(action)).toMatchObject({
      action: { status: "unknown", result: null, code: "BOT_CONNECTIONS_UNKNOWN" },
    });
    const restarted = f.make();
    const result = await restarted.execute(f.owner, {
      action: "decide_action",
      target,
      actionId: action.id,
      expectedDigest: action.digest,
      decision: "approve",
    });
    expect(JSON.stringify(result)).not.toContain("SECRET_TRANSPORT_EXCEPTION");
    expect(f.call).toHaveBeenCalledTimes(1);
  });
  it("lets a read be tried again after a failed call, while a failed send stays held", async () => {
    const f = fixture();
    await f.ready();
    const lookup = await f.prepare("lookup");
    f.call.mockRejectedValueOnce(new Error("fetch failed"));
    expect(await f.approve(lookup)).toMatchObject({ action: { status: "unknown" } });
    const again = await f.prepare("lookup");
    expect(again.id).not.toBe(lookup.id);
    expect(await f.approve(again)).toMatchObject({ action: { status: "result" } });
    expect(f.call).toHaveBeenCalledTimes(2);

    const send = await f.prepare("send");
    f.call.mockRejectedValueOnce(new Error("fetch failed"));
    expect(await f.approve(send)).toMatchObject({ action: { status: "unknown" } });
    expect(await f.prepare("send")).toMatchObject({ id: send.id, status: "unknown" });
    expect(f.call).toHaveBeenCalledTimes(3);
  });
  it("makes room by retiring the oldest settled records when all 256 are used", async () => {
    const f = fixture();
    await f.ready();
    const uncertain = await f.prepare("send", "uncertain@example.test");
    f.call.mockRejectedValueOnce(new Error("fetch failed"));
    await f.approve(uncertain);
    const waiting = await f.prepare("send", "waiting@example.test");
    let oldest: BotConnectionAction | undefined;
    for (let index = 2; index < 256; index++) {
      const action = await f.prepare();
      oldest ??= action;
      await f.run({
        action: "decide_action",
        actionId: action.id,
        expectedDigest: action.digest,
        decision: "decline",
      });
    }
    expect(f.getState().actions).toHaveLength(256);
    const next = await f.prepare();
    expect(next).toMatchObject({ sequence: 257, status: "pending" });
    const ids = f.getState().actions.map((row) => row.id);
    expect(ids).toEqual(expect.arrayContaining([uncertain.id, waiting.id, next.id]));
    expect(ids).not.toContain(oldest!.id);
    await expect(runAction(f, oldest!)).rejects.toThrow("BOT_CONNECTIONS_RETIRED");
    expect(f.call).toHaveBeenCalledTimes(1);
  }, 120_000);
  it("filters registry credentials reflected in a successful tool response", async () => {
    const f = fixture();
    await f.ready();
    const action = await f.prepare();
    f.call.mockResolvedValueOnce({
      text: "Bearer HOST_ONLY_SECRET / HOST_ONLY_SECRET",
      isError: false,
      truncated: false,
    });
    const result = await f.approve(action);
    expect(JSON.stringify(result)).not.toContain("HOST_ONLY_SECRET");
    expect(result).toMatchObject({ action: { result: { text: "[redacted] / [redacted]" } } });
  });
  it("checks access ahead of malformed requests or disk access", async () => {
    const f = fixture();
    f.revoke();
    await expect(f.service.execute(f.owner, { action: "unknown" })).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
    expect(f.persistence.load).not.toHaveBeenCalled();
  });
  it("does not expose secrets reflected in catalog metadata or service errors", async () => {
    const f = fixture();
    f.discover.mockResolvedValueOnce({
      tools: [{ name: "HOST_ONLY_SECRET", inputSchema: { type: "object" } }],
      partial: false,
    });
    await f.ready();
    const catalog = await f.run({ action: "read_catalog", serverName: "mail" });
    expect(catalog).toMatchObject({ catalog: { partial: true, tools: [] } });
  });
  it("registers only canonical tools and never exposes owner policy or supplied targets", async () => {
    const f = fixture();
    await f.ready();
    const tools = new Map<string, PaseoToolDefinition>();
    registerBotsConnectionToolsInScope(
      { callerAgentId: "agent" },
      { service: f.service, resolveAccess: async () => f.agent },
      (name, config, handler) =>
        tools.set(name, { ...config, name, handler } as PaseoToolDefinition),
    );
    expect(tools.size).toBe(8);
    expect([...tools.keys()].some((name) => /approve|set_policy|reserve/.test(name))).toBe(false);
    expect(
      await tools.get("list_bot_connections")!.handler({ target: { agentId: "foreign" } }, {}),
    ).toMatchObject({ isError: true });
    expect(await tools.get("list_bot_connections")!.handler({}, {})).toMatchObject({
      structuredContent: { type: "snapshot" },
    });
  });
  it("re-resolves trusted tool delivery access and returns only denial when it changes after service execution", async () => {
    const f = fixture();
    await f.ready();
    const tools = new Map<string, PaseoToolDefinition>();
    let resolutions = 0;
    registerBotsConnectionToolsInScope(
      { callerAgentId: "agent" },
      {
        service: f.service,
        resolveAccess: async () => {
          if (++resolutions === 2) f.revoke();
          return f.agent;
        },
      },
      (name, config, handler) =>
        tools.set(name, { ...config, name, handler } as PaseoToolDefinition),
    );
    const result = await tools
      .get("list_bot_connection_tools")!
      .handler({ serverName: "mail" }, {});
    expect(resolutions).toBe(2);
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { code: "BOT_CONNECTIONS_DENIED" },
    });
    expect(JSON.stringify(result)).not.toContain("Send mail");
    expect(f.call).not.toHaveBeenCalled();
  });

  it("writes a started row with host-known names and no arguments before an approved run", async () => {
    const f = fixture();
    const audit = auditPort();
    f.ports.audit = audit.port;
    await f.ready();
    const action = await f.prepare("send", "secret-recipient@example.test");
    expect(audit.started).toHaveLength(0);
    await f.approve(action);
    expect(audit.started).toEqual([
      {
        botId: "agent",
        initiator: { kind: "agent", sourceId: "agent" },
        action: "connection.tool.approved:mail/send",
      },
    ]);
    expect(JSON.stringify(audit.started)).not.toContain("secret-recipient");
    expect(audit.failed).toHaveLength(0);
  });
  it("does not call the connection when the started row cannot be written", async () => {
    const f = fixture();
    const audit = auditPort();
    audit.port.startRun.mockRejectedValue(new Error("BOT_RUN_AUDIT_UNAVAILABLE"));
    f.ports.audit = audit.port;
    await f.ready();
    const action = await f.prepare();
    await expect(f.approve(action)).rejects.toThrow("BOT_CONNECTIONS_UNAVAILABLE");
    expect(f.call).not.toHaveBeenCalled();
  });
  it("writes a failed row when the call fails or the tool reports an error", async () => {
    const f = fixture();
    const audit = auditPort();
    f.ports.audit = audit.port;
    await f.ready();
    f.call.mockRejectedValueOnce(new Error("boom with a secret"));
    await f.approve(await f.prepare("send", "a@example.test"));
    expect(audit.failed).toEqual([{ runId: "run-1", reason: "BOT_CONNECTIONS_UNKNOWN" }]);
    f.call.mockResolvedValueOnce({ text: "no", isError: true, truncated: false });
    await f.approve(await f.prepare("send", "b@example.test"));
    expect(audit.failed[1]).toMatchObject({ runId: "run-2" });
  });

  it("labels a held action with its kind and offers only once without a standing store", async () => {
    const f = fixture();
    await f.ready();
    expect(await read(f, await f.prepare())).toMatchObject({
      kind: "send",
      status: "pending",
      answers: ["once"],
    });
  });

  it("offers conversation and always for send, and only once for an unrecognized tool", async () => {
    const f = fixture();
    f.ports.standing = memoryStanding().answers;
    f.discover.mockResolvedValue({
      tools: [
        { name: "send", inputSchema: { type: "object" } },
        { name: "frobnicate", inputSchema: { type: "object" } },
      ],
      partial: false,
    });
    await f.ready();
    expect((await read(f, await f.prepare("send"))).answers).toEqual([
      "once",
      "conversation",
      "always",
    ]);
    expect(await read(f, await f.prepare("frobnicate"))).toMatchObject({
      kind: "other",
      answers: ["once"],
    });
  });

  it("an Owner conversation answer lets the same tool run again without asking, and is audited", async () => {
    const f = fixture();
    f.ports.standing = memoryStanding().answers;
    const started: Array<{ action: string }> = [];
    f.ports.audit = {
      startRun: async (binding) => {
        started.push(binding);
        return `run-${started.length}`;
      },
      failRun: async () => {},
    };
    await f.ready();
    await decideWith(f, await f.prepare("send", "a@example.test"), "conversation");
    expect(f.call).toHaveBeenCalledOnce();
    const second = await f.prepare("send", "b@example.test");
    expect(second.status).toBe("ready");
    expect((await read(f, second)).standing).toBe("conversation");
    const ran = await runAction(f, second);
    expect(ran.type === "action" && ran.action.status).toBe("result");
    expect(f.call).toHaveBeenCalledTimes(2);
    expect(started.map((row) => row.action)).toEqual([
      "connection.tool.approved.conversation:mail/send",
      "connection.tool.conversation:mail/send",
    ]);
  });

  it("an answer does not carry to another tool, or past the Owner changing the tool", async () => {
    const f = fixture();
    f.ports.standing = memoryStanding().answers;
    f.discover.mockResolvedValue({
      tools: [
        { name: "send", inputSchema: { type: "object" } },
        { name: "reply", inputSchema: { type: "object" } },
      ],
      partial: false,
    });
    await f.ready();
    await decideWith(f, await f.prepare("send"), "conversation");
    expect((await f.prepare("reply")).status).toBe("pending");
    const catalog = await f.run({ action: "read_catalog", serverName: "mail" });
    if (catalog.type !== "catalog") throw new Error("not catalog");
    await f.run({
      action: "set_tool",
      serverName: "mail",
      toolName: "send",
      expectedRevision: catalog.catalog.revision,
      enabled: true,
      requiresApproval: true,
    });
    expect((await f.prepare("send", "again@example.test")).status).toBe("pending");
  });

  it("always survives a new standing store over the same file", async () => {
    const f = fixture();
    const store = memoryStanding();
    f.ports.standing = store.answers;
    await f.ready();
    await decideWith(f, await f.prepare("send"), "always");
    expect(JSON.stringify(store.saved())).toContain('"toolName":"send"');
    f.ports.standing = new BotsStandingAnswers(store.persistence);
    expect((await f.prepare("send", "later@example.test")).status).toBe("ready");
  });

  it("refuses a standing answer for pay, share, credential and unrecognized tools", async () => {
    const f = fixture();
    const store = memoryStanding();
    f.ports.standing = store.answers;
    const tools = ["pay_invoice", "share_document", "change_password", "frobnicate"];
    f.discover.mockResolvedValue({
      tools: tools.map((name) => ({ name, inputSchema: { type: "object" } })),
      partial: false,
    });
    await f.ready();
    for (const tool of tools) {
      const held = await f.prepare(tool);
      for (const answer of ["conversation", "always"] as const)
        await expect(decideWith(f, held, answer)).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    }
    expect(f.call).not.toHaveBeenCalled();
    expect(store.saved()).toBeNull();
  });

  it("pay, share and credential tools ask even when the Owner turned Ask-first off", async () => {
    const f = fixture();
    f.discover.mockResolvedValue({
      tools: [{ name: "pay_invoice", inputSchema: { type: "object" } }],
      partial: false,
    });
    await f.ready();
    const catalog = await f.run({ action: "read_catalog", serverName: "mail" });
    if (catalog.type !== "catalog") throw new Error("not catalog");
    await f.run({
      action: "set_tool",
      serverName: "mail",
      toolName: "pay_invoice",
      expectedRevision: catalog.catalog.revision,
      enabled: true,
      requiresApproval: false,
    });
    const held = await f.prepare("pay_invoice");
    expect(held).toMatchObject({ requiresApproval: true, status: "pending" });
    await expect(runAction(f, held)).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
  });

  it("only the Owner decides: an agent cannot answer, and a decline carries no answer", async () => {
    const f = fixture();
    f.ports.standing = memoryStanding().answers;
    await f.ready();
    const held = await f.prepare("send");
    for (const answer of [undefined, "once", "conversation", "always"] as const)
      await expect(decideWith(f, held, answer, f.agent)).rejects.toThrow("BOT_CONNECTIONS_DENIED");
    await expect(
      f.run({
        action: "decide_action",
        actionId: held.id,
        expectedDigest: held.digest,
        decision: "decline",
        answer: "always",
      }),
    ).rejects.toThrow("BOT_CONNECTIONS_INVALID");
    expect(f.call).not.toHaveBeenCalled();
  });

  it("a standing answer is not honored when the store cannot be read", async () => {
    const f = fixture();
    f.ports.standing = new BotsStandingAnswers({
      load: async () => ({ version: 1, always: "corrupt" }),
      save: async () => {},
    });
    await f.ready();
    expect((await f.prepare("send")).status).toBe("pending");
  });
  describe("standing approvals list (ADR-0173)", () => {
    const snapshotStanding = async (f: ReturnType<typeof fixture>, access = f.owner) => {
      const result = await f.run({ action: "snapshot" }, access);
      if (result.type !== "snapshot") throw new Error("not snapshot");
      return result.snapshot.standing;
    };
    async function withAnswers() {
      const f = fixture();
      const store = memoryStanding();
      f.ports.standing = store.answers;
      const audit = auditPort();
      f.ports.audit = audit.port;
      await f.ready();
      return { f, store, audit };
    }

    it("lists the Owner's answers with last used time and the audit run of the last use", async () => {
      const { f } = await withAnswers();
      await decideWith(f, await f.prepare("send", "a@example.test"), "always");
      const first = (await snapshotStanding(f))!;
      expect(first.entries).toHaveLength(1);
      expect(first.entries[0]).toMatchObject({
        scope: "always",
        serverName: "mail",
        toolName: "send",
        kind: "send",
        runId: "run-1",
      });
      const second = await f.prepare("send", "b@example.test");
      await runAction(f, second);
      const again = (await snapshotStanding(f))!.entries[0]!;
      expect(again.runId).toBe("run-2");
      expect(again.lastUsedAt).toBeGreaterThanOrEqual(first.entries[0]!.lastUsedAt!);
    });

    it("never carries arguments or results", async () => {
      const { f } = await withAnswers();
      await decideWith(f, await f.prepare("send", "secret-recipient@example.test"), "conversation");
      expect(JSON.stringify(await snapshotStanding(f))).not.toContain("secret-recipient");
    });

    it("is absent without a standing store and for an agent's snapshot", async () => {
      const bare = fixture();
      await bare.ready();
      expect(await snapshotStanding(bare)).toBeUndefined();
      const { f } = await withAnswers();
      await decideWith(f, await f.prepare("send"), "always");
      expect(await snapshotStanding(f, f.agent)).toBeUndefined();
    });

    it("an agent cannot turn an answer off", async () => {
      const { f } = await withAnswers();
      await decideWith(f, await f.prepare("send"), "always");
      const id = (await snapshotStanding(f))!.entries[0]!.id;
      await expect(f.run({ action: "revoke_standing", standingId: id }, f.agent)).rejects.toThrow(
        "BOT_CONNECTIONS_DENIED",
      );
      expect((await snapshotStanding(f))!.entries).toHaveLength(1);
      expect((await f.prepare("send", "x@example.test")).status).toBe("ready");
    });

    it("an Owner turns an always answer off: the next action asks again, and an audit row is written", async () => {
      const { f, store, audit } = await withAnswers();
      await decideWith(f, await f.prepare("send"), "always");
      const id = (await snapshotStanding(f))!.entries[0]!.id;
      const result = await f.run({ action: "revoke_standing", standingId: id });
      expect(result.type === "snapshot" && result.snapshot.standing?.entries).toEqual([]);
      expect(JSON.stringify(store.saved())).not.toContain('"toolName":"send"');
      expect((await f.prepare("send", "later@example.test")).status).toBe("pending");
      expect(audit.started.at(-1)).toMatchObject({
        action: "connection.standing.off:mail/send",
        initiator: { kind: "person", sourceId: "local-owner" },
      });
    });

    it("turns a conversation answer off the same way", async () => {
      const { f } = await withAnswers();
      await decideWith(f, await f.prepare("send"), "conversation");
      const id = (await snapshotStanding(f))!.entries[0]!.id;
      await f.run({ action: "revoke_standing", standingId: id });
      expect((await f.prepare("send", "later@example.test")).status).toBe("pending");
    });

    it("an unknown id, or one that is not this Bot's, removes nothing", async () => {
      const { f } = await withAnswers();
      await decideWith(f, await f.prepare("send"), "always");
      await expect(f.run({ action: "revoke_standing", standingId: "no-such-id" })).rejects.toThrow(
        "BOT_CONNECTIONS_UNAVAILABLE",
      );
      expect((await snapshotStanding(f))!.entries).toHaveLength(1);
    });

    it("an unreadable saved list is reported as unavailable, not empty, and still fails closed", async () => {
      const f = fixture();
      f.ports.standing = new BotsStandingAnswers({
        load: async () => ({ version: 1, always: "corrupt" }),
        save: async () => {},
      });
      await f.ready();
      expect(await snapshotStanding(f)).toEqual({ entries: [], unavailable: true });
      await expect(f.run({ action: "revoke_standing", standingId: "x" })).rejects.toThrow(
        "BOT_CONNECTIONS_UNAVAILABLE",
      );
    });

    it("turning off is refused when the host keeps no standing answers", async () => {
      const f = fixture();
      await f.ready();
      await expect(f.run({ action: "revoke_standing", standingId: "x" })).rejects.toThrow(
        "BOT_CONNECTIONS_UNSUPPORTED",
      );
    });
  });
});

describe("smart auto-review on a held connection action", () => {
  const schema = {
    type: "object",
    properties: { recipient: { type: "string" } },
    required: ["recipient"],
    additionalProperties: false,
  };
  async function withReviewer() {
    const f = fixture();
    await f.ready();
    const catalog = await f.run({ action: "read_catalog", serverName: "mail" }, f.agent);
    if (catalog.type !== "catalog") throw new Error("not catalog");
    f.discover.mockResolvedValue({
      tools: [
        { name: "lookup", inputSchema: schema, annotations: { readOnlyHint: true } },
        { name: "send", inputSchema: schema },
        { name: "update_record", inputSchema: schema },
      ],
      partial: false,
    });
    await f.run({
      action: "refresh_catalog",
      serverName: "mail",
      expectedRevision: catalog.catalog.revision,
    });
    const review = vi.fn(async () => ({
      verdict: "deny" as const,
      reason: "The reviewer judged this action genuinely dangerous.",
      code: null,
      decisionId: "9",
    }));
    const noteOwnerAnswer = vi.fn(async () => {});
    f.ports.reviewer = { review, noteOwnerAnswer };
    return { f, review, noteOwnerAnswer };
  }
  const attempt = (f: ReturnType<typeof fixture>, action: { id: string; digest: string }) =>
    f.run({ action: "run_action", actionId: action.id, expectedDigest: action.digest }, f.agent);

  it("denies a default ask, holds the card, and records the Owner's allow", async () => {
    const { f, review, noteOwnerAnswer } = await withReviewer();
    const action = await f.prepare("update_record");
    expect(action.status).toBe("pending");
    await expect(attempt(f, action)).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    expect(review).toHaveBeenCalledTimes(1);
    const denied = f.getState().actions.find((row) => row.id === action.id);
    expect(denied?.reviewerDenied).toMatchObject({
      reason: "The reviewer judged this action genuinely dangerous.",
      decisionId: "9",
    });
    // The Owner may still allow this one action.
    await decideWith(f, action);
    expect(noteOwnerAnswer).toHaveBeenCalledWith("9", "allow");
    expect(f.call).toHaveBeenCalledTimes(1);
  });

  it("records the Owner's decline, and the action does not run", async () => {
    const { f, noteOwnerAnswer } = await withReviewer();
    const action = await f.prepare("update_record");
    await expect(attempt(f, action)).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    const result = await f.run({
      action: "decide_action",
      actionId: action.id,
      expectedDigest: action.digest,
      decision: "decline",
    });
    expect(result.type === "action" && result.action.status).toBe("declined");
    expect(noteOwnerAnswer).toHaveBeenCalledWith("9", "deny");
    expect(f.call).not.toHaveBeenCalled();
  });
});
