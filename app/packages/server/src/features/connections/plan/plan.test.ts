// Below Premium, agents get no connected account and no new app can be connected.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { PreviewEntitlement } from "../../mobile-viewer/client-preview/entitlement.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { findConnector } from "../connectors/catalog.js";
import { ConnectorAccountStore } from "../connectors/store.js";
import { ConnectorsService } from "../connectors/service.js";
import { HostSettingsSession } from "../../../server/session/host-settings-session.js";
import { createServiceConnectionToolPort } from "../service-connections/agent-tools.js";
import { connectionFixture } from "../service-connections/test-fixtures.js";
import {
  CONNECTIONS_PLAN_REQUIRED,
  connectionsIncluded,
  createRestartGrace,
  RESTART_GRACE_MS,
  guardConnectionsPlanTools,
  isConnectorServer,
  planAllowedServer,
  planGatedIntegrationContext,
} from "./index.js";

const endpoint = findConnector("github")!.endpoint;
if (endpoint.kind !== "mcp") throw new Error("fixture needs an MCP connector");
const connector: McpServerConfig = { type: "http", url: endpoint.url };
const manual: McpServerConfig = { type: "http", url: "https://example.test/mcp" };
const hostServers = { "amble-connector-github": connector, mine: manual };

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("which plans include Connections", () => {
  it.each([
    ["premium", true],
    ["ai", true],
    ["business", true],
    ["free", false],
    [null, false],
    ["unknown", false],
  ])("%s: %s", (tier, expected) => {
    expect(connectionsIncluded(tier)).toBe(expected);
  });

  it("counts only the servers Connections added", () => {
    expect(isConnectorServer("amble-connector-github", connector)).toBe(true);
    expect(isConnectorServer("github", connector)).toBe(false);
    expect(isConnectorServer("amble-connector-github", manual)).toBe(false);
    expect(isConnectorServer("mine", manual)).toBe(false);
  });
});

describe.each([true, false])("an agent launch and its tool requests (included: %s)", (included) => {
  function setup() {
    const agents = new AgentManager({
      logger: createTestLogger(),
      connectionsPlanCheck: () => included,
    });
    agents.setHostMcpServers(hostServers);
    return agents;
  }

  it("carries connector servers only on an included plan", () => {
    const launch = Reflect.get(setup(), "resolveProviderLaunchConfig") as (...args: unknown[]) => {
      mcpServers?: Record<string, McpServerConfig>;
    };
    const config = launch.call(setup(), { provider: "claude", cwd: "/tmp" }, {}, undefined);
    expect(Object.keys(config.mcpServers ?? {}).sort()).toEqual(
      included ? ["amble-connector-github", "mine"] : ["mine"],
    );
  });

  it("denies a connector tool in a chat that already had it", async () => {
    const agents = setup();
    const respond = vi.spyOn(agents, "respondToPermission").mockResolvedValue(undefined as never);
    const shown = vi.fn();
    Reflect.set(agents, "showPendingPermission", shown);
    const handle = Reflect.get(agents, "onStreamPermissionRequested") as (
      params: unknown,
    ) => Promise<void>;
    const ask = (name: string) =>
      handle.call(agents, {
        agent: { id: "agent", provider: "claude", labels: {}, config: {} },
        event: { type: "permission_requested", request: { id: name, kind: "tool", name } },
        options: undefined,
        flags: {},
      });
    await ask("mcp__amble-connector-github__create_issue");
    if (included) expect(respond).not.toHaveBeenCalled();
    else
      expect(respond).toHaveBeenCalledWith("agent", "mcp__amble-connector-github__create_issue", {
        behavior: "deny",
        message: CONNECTIONS_PLAN_REQUIRED,
      });
    respond.mockClear();
    await ask("mcp__mine__lookup");
    expect(respond).not.toHaveBeenCalled();
  });
});

describe("the linked-context tools", () => {
  it.each([true, false])("integrations_get_context (included: %s)", async (included) => {
    const handler = vi.fn(async () => ({ content: [] }));
    let registered!: (input: unknown, context: unknown) => Promise<unknown>;
    guardConnectionsPlanTools<object, unknown, unknown, unknown>(
      (_name, _config, run) => {
        registered = run;
      },
      () => included,
    )("integrations_get_context", {}, handler);
    const result = await registered({}, {});
    expect(handler).toHaveBeenCalledTimes(included ? 1 : 0);
    if (!included)
      expect(result).toEqual({
        content: [{ type: "text", text: CONNECTIONS_PLAN_REQUIRED }],
        isError: true,
      });
  });

  it.each([true, false])("Manager connector sources (included: %s)", async (included) => {
    const resolve = vi.fn(async () => ({
      status: "unavailable" as const,
      code: "not_found" as const,
      message: "reached",
    }));
    const result = await planGatedIntegrationContext({ resolve }, () => included).resolve(
      "https://github.com/a/b/issues/1",
    );
    expect(result).toMatchObject({ message: included ? "reached" : CONNECTIONS_PLAN_REQUIRED });
    expect(resolve).toHaveBeenCalledTimes(included ? 1 : 0);
  });
});

describe("MCP app views", () => {
  it.each([true, false])("reach a connector app only when included: %s", (included) => {
    expect(planAllowedServer("amble-connector-github", connector, included)).toBe(
      included ? connector : undefined,
    );
    expect(planAllowedServer("mine", manual, included)).toBe(manual);
  });
});

describe("saving a linked-context token", () => {
  it.each([true, false])("is allowed only when included: %s", async (included) => {
    const paseoHome = await mkdtemp(path.join(tmpdir(), "amble-connections-plan-"));
    dirs.push(paseoHome);
    const emit = vi.fn();
    const session = new HostSettingsSession({
      paseoHome,
      connectionsIncluded: () => included,
      canManage: () => true,
      emit,
    } as unknown as ConstructorParameters<typeof HostSettingsSession>[0]);
    const send = (message: object) => session.handle(message as never);
    const saved = send({
      type: "integrations.connection.save.request",
      requestId: "save",
      provider: "linear",
      token: "lin_api_synthetic0000000000000000000000000000",
    });
    if (included) await saved;
    else await expect(saved).rejects.toThrow(CONNECTIONS_PLAN_REQUIRED);
    expect(emit).toHaveBeenCalledTimes(included ? 1 : 0);
    await send({ type: "integrations.connection.list.request", requestId: "list" });
    await send({
      type: "integrations.connection.remove.request",
      requestId: "remove",
      provider: "linear",
    });
    expect(emit).toHaveBeenCalledTimes(included ? 3 : 2);
  });
});

describe("connections_get_context and connections_read", () => {
  const fixture = connectionFixture();
  it("works on Premium and is refused once the plan drops, including mid-call", async () => {
    const home = fixture.home();
    let tier = "premium";
    const placement = { assertCurrent: () => {} };
    const port = createServiceConnectionToolPort({
      paseoHome: home,
      connectionsIncluded: () => connectionsIncluded(tier),
      getAgent: () => ({ cwd: home, workspaceId: "workspace", provider: "claude" }),
      getLocalOwnerTurn: () => turn,
      isRemoteProvider: () => false,
      requirePrincipal: () => ({ permissions: [] }),
      captureWorkspace: async () => ({
        ...placement,
        record: { cwd: home, projectId: "project" },
      }),
      captureProject: async () => ({ ...placement, record: {} }),
    });
    const turn = {};
    const access = await port.resolveAccess("agent");
    expect(access?.service.list().length).toBeGreaterThan(0);
    tier = "free";
    expect(() => access!.assertCurrent()).toThrow();
    expect(() => access!.service.list()).toThrow();
    await expect(port.resolveAccess("agent")).rejects.toThrow(CONNECTIONS_PLAN_REQUIRED);
  });
});

describe("connecting from the computer", () => {
  const services = connectionFixture();
  it.each([true, false])("service connections (included: %s)", async (included) => {
    const service = services.service({
      paseoHome: services.home(),
      clients: {},
      isAuthorized: () => true,
      planAllows: () => included,
    });
    const saved = service.saveAccessToken({ providerId: "gmail", accessToken: "synthetic-token" });
    const started = await service.start("gmail");
    if (included) {
      expect(saved.status).toBe("saved");
      expect(started).toMatchObject({ code: "oauth_not_configured" });
    } else {
      expect(saved).toMatchObject({ status: "error", message: CONNECTIONS_PLAN_REQUIRED });
      expect(started).toMatchObject({ status: "error", message: CONNECTIONS_PLAN_REQUIRED });
    }
    // Listing and disconnecting work on any plan.
    expect(service.list().length).toBeGreaterThan(0);
    expect(service.disconnect("gmail").providerId).toBe("gmail");
  });

  it("refuses a new app on Free and keeps what is saved removable", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "amble-connections-plan-"));
    dirs.push(dir);
    const registry: Record<string, McpServerConfig> = {};
    let included = true;
    const service = new ConnectorsService({
      accounts: new ConnectorAccountStore(path.join(dir, "accounts.json")),
      planAllows: () => included,
      registry: {
        read: () => registry,
        write: (write) => {
          Object.assign(registry, write.servers);
          for (const name of write.removeServers ?? []) delete registry[name];
          return { ok: true } as never;
        },
      },
    });
    await service.connect({ connectorId: "github", key: "synthetic-key" });
    included = false;
    await expect(
      service.connect({ connectorId: "github", key: "synthetic-key" }),
    ).rejects.toMatchObject({ code: "CONNECTOR_PLAN_REQUIRED" });
    expect(registry["amble-connector-github"]).toBeDefined();
    expect((await service.catalog()).length).toBeGreaterThan(0);
    await expect(service.disconnect("github")).resolves.toMatchObject({ ok: true });
    await expect(service.delete("github")).resolves.toMatchObject({ ok: true });
  });
});

describe("after a restart, before the first lease", () => {
  const start = Date.parse("2026-12-16T12:00:00.000Z");
  const day = 24 * 60 * 60_000;

  /** One daemon process: what bootstrap wires together, on a settable clock. */
  async function boot(paseoHome: string, clock: { now: number }) {
    const grace = await createRestartGrace({ paseoHome, now: () => clock.now });
    const entitlement = new PreviewEntitlement(
      () => {},
      () => clock.now,
    );
    entitlement.onLeaseUpdate(() => grace.observe(entitlement.currentLease()));
    const paid = (membershipMs = 30 * day) =>
      entitlement.update({
        tier: "premium",
        expiresAt: new Date(clock.now + 5 * 60_000).toISOString(),
        membershipExpiresAt: new Date(clock.now + membershipMs).toISOString(),
      });
    /** What the desktop sends for Free, and when it quits. */
    const free = () => entitlement.update({});
    const included = () => grace.active() || connectionsIncluded(entitlement.tier());
    const stop = async () => {
      entitlement.close();
      await grace.saved();
    };
    return { paid, free, included, stop };
  }

  async function home() {
    const dir = await mkdtemp(path.join(tmpdir(), "amble-connections-grace-"));
    dirs.push(dir);
    return dir;
  }

  it("keeps Connections for a host that was paid, for at most ten minutes", async () => {
    const dir = await home();
    const clock = { now: start };
    const first = await boot(dir, clock);
    first.paid();
    // Quitting the desktop withdraws the lease; the record must survive it.
    first.free();
    expect(first.included()).toBe(false);
    await first.stop();
    const next = await boot(dir, clock);
    expect(next.included()).toBe(true);
    clock.now += RESTART_GRACE_MS - 1;
    expect(next.included()).toBe(true);
    clock.now += 1;
    expect(next.included()).toBe(false);
  });

  it("is Free for a host that was Free", async () => {
    const dir = await home();
    const clock = { now: start };
    const first = await boot(dir, clock);
    expect(first.included()).toBe(false);
    first.free();
    await first.stop();
    expect((await boot(dir, clock)).included()).toBe(false);
  });

  it("never lasts past the paid term", async () => {
    const dir = await home();
    const clock = { now: start };
    const first = await boot(dir, clock);
    first.paid(day);
    await first.stop();
    clock.now = start + day - 60_000;
    const late = await boot(dir, clock);
    expect(late.included()).toBe(true);
    clock.now = start + day;
    expect(late.included()).toBe(false);
    expect((await boot(dir, clock)).included()).toBe(false);
  });

  it("ends when the first lease says Free, and is forgotten", async () => {
    const dir = await home();
    const clock = { now: start };
    const first = await boot(dir, clock);
    first.paid();
    await first.stop();
    const next = await boot(dir, clock);
    next.free();
    expect(next.included()).toBe(false);
    await next.stop();
    expect((await boot(dir, clock)).included()).toBe(false);
  });

  it.each(["not json", '{"paidUntil":"tomorrow"}', "{}"])(
    "reads a damaged record as Free: %s",
    async (text) => {
      const dir = await home();
      await writeFile(path.join(dir, "connections-plan.json"), text);
      expect((await boot(dir, { now: start })).included()).toBe(false);
    },
  );
});
