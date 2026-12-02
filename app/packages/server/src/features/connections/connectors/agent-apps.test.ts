import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import type { ToolConnectionLaunch } from "../../diagnostics/tool-connection-diagnostics/types.js";
import { applyMcpRegistryWrite } from "../../mcp/mcp-servers/index.js";
import type { McpOauthStatus } from "../../mcp/mcp-oauth/index.js";
import {
  connectorAgentLaunchPort,
  connectorLaunchState,
  credentialDigest,
  type ConnectorAgentManagerView,
} from "./agent-apps.js";
import { ConnectorAccountStore } from "./store.js";
import { ConnectorsError, ConnectorsService } from "./service.js";

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

function launch(overrides: Partial<ToolConnectionLaunch> = {}): ToolConnectionLaunch {
  return {
    agentId: "a1",
    provider: "claude",
    active: true,
    supportsMcpServers: true,
    known: true,
    config: { type: "http", url: "https://example.test/mcp" },
    ...overrides,
  };
}

/** A captured launch whose app server carried `Authorization: <value>`. */
function launchWith(value: string): ToolConnectionLaunch {
  return launch({
    config: { type: "http", url: "https://example.test/mcp", headers: { Authorization: value } },
  });
}

describe("one app's state for one agent comes from the captured launch only", () => {
  test.each([
    ["the app's server was in the launch", launch(), false, "ready"],
    ["the conversation started without it", launch({ config: undefined }), false, "reload"],
    ["the launch was never captured", launch({ known: false, config: undefined }), false, "reload"],
    ["no conversation is running", launch({ active: false, known: false }), false, "not-running"],
    ["the agent is not loaded", undefined, false, "not-running"],
    [
      "the provider takes no MCP servers",
      launch({ supportsMcpServers: false }),
      false,
      "unsupported",
    ],
    ["the agent never receives host servers", launch(), true, "unsupported"],
  ] as const)("%s", (_, captured, withheld, expected) => {
    expect(connectorLaunchState(captured, withheld)).toBe(expected);
  });
});

describe("a signed-in or keyed app is ready only with the credential the host holds now", () => {
  const expected = { header: "Authorization", digest: credentialDigest("Bearer current") };

  test.each([
    ["the launch carried the current credential", launchWith("Bearer current"), "ready"],
    [
      "the header name differs only in case",
      launch({
        config: {
          type: "http",
          url: "https://example.test/mcp",
          headers: { authorization: "Bearer current" },
        },
      }),
      "ready",
    ],
    ["the sign-in finished after the chat started", launch(), "reload"],
    ["the key or token was replaced since", launchWith("Bearer older"), "reload"],
    [
      "the launch was a local command",
      launch({ config: { type: "stdio", command: "server" } }),
      "reload",
    ],
  ] as const)("%s", (_, captured, state) => {
    expect(connectorLaunchState(captured, false, expected)).toBe(state);
  });
});

function manager(overrides: Partial<ConnectorAgentManagerView> = {}): ConnectorAgentManagerView {
  return {
    getToolConnectionLaunch: () => undefined,
    getAgent: () => ({ provider: "claude", config: {} }),
    isManagerCoordinator: () => false,
    isRemoteModelProvider: () => false,
    isSongNativeMcpSuppressed: async () => false,
    ...overrides,
  };
}

describe("agents that never receive the computer's app servers", () => {
  test.each([
    ["a Manager", { isManagerCoordinator: () => true }],
    ["a remote-model provider", { isRemoteModelProvider: () => true }],
    [
      "a remote-inference agent",
      { getAgent: () => ({ provider: "claude", config: { remoteInference: true } }) },
    ],
    ["a Bots-managed agent", { isSongNativeMcpSuppressed: async () => true }],
  ] as const)("%s is withheld", async (_, overrides) => {
    const port = connectorAgentLaunchPort(manager(overrides as Partial<ConnectorAgentManagerView>));
    await expect(port.withholdsHostServers("a1")).resolves.toBe(true);
  });

  test("an ordinary loaded agent is not withheld, and an unknown one is not judged", async () => {
    await expect(connectorAgentLaunchPort(manager()).withholdsHostServers("a1")).resolves.toBe(
      false,
    );
    const missing = connectorAgentLaunchPort(manager({ getAgent: () => null }));
    await expect(missing.withholdsHostServers("a1")).resolves.toBe(false);
  });
});

async function service(agents?: ConnectorAgentManagerView, oauthToken?: () => string | null) {
  let oauthState: McpOauthStatus = { state: "connected" };
  const dir = await mkdtemp(path.join(tmpdir(), "amble-agent-apps-"));
  dirs.push(dir);
  const registry: McpServerRegistry = {};
  const connectors = new ConnectorsService({
    accounts: new ConnectorAccountStore(path.join(dir, "connectors", "accounts.json")),
    registry: {
      read: () => registry,
      write: (write) => {
        const result = applyMcpRegistryWrite({ current: registry, write });
        if (result.ok) {
          for (const name of Object.keys(write.servers ?? {}))
            registry[name] = write.servers![name]!;
          for (const name of write.removeServers ?? []) delete registry[name];
        }
        return result;
      },
    },
    ...(agents ? { agents } : {}),
    ...(oauthToken
      ? {
          oauth: {
            start: async () => oauthState,
            status: async () => oauthState,
            disconnect: async () => {
              oauthState = { state: "disconnected" };
            },
            authorizationHeader: async (_name: string, lookaheadMs?: number) => {
              // Readiness must read the stored token without refreshing it.
              expect(lookaheadMs).toBe(Number.NEGATIVE_INFINITY);
              return oauthToken();
            },
          },
        }
      : {}),
  });
  return { connectors, registry };
}

describe("ConnectorsService.agentApps", () => {
  test("is unavailable without the agent manager's launches", async () => {
    const { connectors } = await service();
    await expect(connectors.agentApps("a1")).rejects.toEqual(
      new ConnectorsError("CONNECTOR_UNAVAILABLE"),
    );
  });

  test("lists connected apps only, with the agent's launch state and no secret", async () => {
    const seen: string[] = [];
    const { connectors } = await service(
      manager({
        getToolConnectionLaunch: (_agentId, name) => {
          seen.push(name);
          return name === "amble-connector-github"
            ? launchWith("Bearer ghp_secret_value")
            : launch({ config: undefined });
        },
      }),
    );
    await connectors.connect({ connectorId: "github", key: "ghp_secret_value" });
    await connectors.connect({ connectorId: "notion", key: "ntn_secret_value" });
    await connectors.disconnect("notion");
    const apps = await connectors.agentApps("a1");
    expect(apps).toEqual([{ connectorId: "github", name: "GitHub", launch: "ready" }]);
    expect(seen).toEqual(["amble-connector-github"]);
    expect(JSON.stringify(apps)).not.toContain("ghp_secret_value");
  });

  test("an app whose registry entry was removed by hand is not offered", async () => {
    const { connectors, registry } = await service(
      manager({ getToolConnectionLaunch: () => launch() }),
    );
    await connectors.connect({ connectorId: "github", key: "ghp_secret_value" });
    delete registry["amble-connector-github"];
    await expect(connectors.agentApps("a1")).resolves.toEqual([]);
  });

  test("a conversation that started before the app was connected needs a reload", async () => {
    const { connectors } = await service(
      manager({ getToolConnectionLaunch: () => launch({ config: undefined }) }),
    );
    await connectors.connect({ connectorId: "github", key: "ghp_secret_value" });
    await expect(connectors.agentApps("a1")).resolves.toEqual([
      { connectorId: "github", name: "GitHub", launch: "reload" },
    ]);
  });

  test("a key replaced after the chat started needs a reload", async () => {
    const { connectors } = await service(
      manager({ getToolConnectionLaunch: () => launchWith("Bearer ghp_first_value") }),
    );
    await connectors.connect({ connectorId: "github", key: "ghp_first_value" });
    await expect(connectors.agentApps("a1")).resolves.toEqual([
      { connectorId: "github", name: "GitHub", launch: "ready" },
    ]);
    await connectors.connect({ connectorId: "github", key: "ghp_second_value" });
    const apps = await connectors.agentApps("a1");
    expect(apps).toEqual([{ connectorId: "github", name: "GitHub", launch: "reload" }]);
    expect(JSON.stringify(apps)).not.toMatch(/ghp_|Bearer/);
  });

  test("an OAuth app is ready only when the chat launched with the current token", async () => {
    let token: string | null = "Bearer token-one";
    let captured = launch();
    const { connectors } = await service(
      manager({ getToolConnectionLaunch: () => captured }),
      () => token,
    );
    await connectors.connect({ connectorId: "notion" });
    // Launched while the sign-in was still pending: no Authorization header.
    await expect(connectors.agentApps("a1")).resolves.toEqual([
      { connectorId: "notion", name: "Notion", launch: "reload" },
    ]);
    captured = launchWith("Bearer token-one");
    await expect(connectors.agentApps("a1")).resolves.toEqual([
      { connectorId: "notion", name: "Notion", launch: "ready" },
    ]);
    // Disconnect and sign in again: the running chat still holds the earlier token.
    token = "Bearer token-two";
    const apps = await connectors.agentApps("a1");
    expect(apps).toEqual([{ connectorId: "notion", name: "Notion", launch: "reload" }]);
    expect(JSON.stringify(apps)).not.toContain("token-");
  });

  test("an OAuth app with no usable token on the host is not offered", async () => {
    const { connectors } = await service(
      manager({ getToolConnectionLaunch: () => launchWith("Bearer token-one") }),
      () => null,
    );
    await connectors.connect({ connectorId: "notion" });
    await expect(connectors.agentApps("a1")).resolves.toEqual([]);
  });
});
