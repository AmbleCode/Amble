import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import { McpDiagnosticTransportError } from "../../../integrations/mcp-diagnostics/index.js";
import type { McpOauthStatus } from "../../mcp/mcp-oauth/index.js";
import { applyMcpRegistryWrite } from "../../mcp/mcp-servers/index.js";
import { ConnectorAccountStore } from "./store.js";
import { ConnectorsError, ConnectorsService } from "./service.js";
import {
  ConnectorToolsError,
  connectorToolsCode,
  summarizeConnectorTools,
  type ConnectorToolLister,
  type RawConnectorTool,
} from "./tools.js";

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe("summarizeConnectorTools keeps names and short text only", () => {
  test("left-out names, duplicates and anything repeating a credential mark the list partial", () => {
    const result = summarizeConnectorTools({
      tools: [
        { name: "send_email", description: "Send an\n  email   to someone." },
        { name: "send_email", description: "duplicate" },
        { name: "bad name!" },
        { name: "leak", description: "token is ghp_secret_value" },
        { name: "titled", annotations: { title: "Titled tool" } },
        { name: "ghp_secret_value" },
      ],
      partial: false,
      secrets: ["Bearer ghp_secret_value"],
    });
    expect(result).toEqual({
      tools: [
        { name: "send_email", description: "Send an email to someone." },
        { name: "leak" },
        { name: "titled", title: "Titled tool" },
      ],
      partial: true,
    });
  });

  test("descriptions are one bounded line and the list is at most 128 tools", () => {
    const many: RawConnectorTool[] = Array.from({ length: 130 }, (_, index) => ({
      name: `tool_${index}`,
      description: "x".repeat(500),
    }));
    const result = summarizeConnectorTools({ tools: many, partial: false, secrets: [] });
    expect(result.tools).toHaveLength(128);
    expect(result.partial).toBe(true);
    expect(result.tools[0]!.description).toHaveLength(300);
    expect(result.tools[0]!.description!.endsWith("…")).toBe(true);
  });

  test("the reader's failures become connector codes", () => {
    const code = (value: ConstructorParameters<typeof McpDiagnosticTransportError>[0]) =>
      connectorToolsCode(new McpDiagnosticTransportError(value));
    expect(code("TOOL_DIAGNOSTICS_AUTHENTICATION")).toBe("CONNECTOR_TOOLS_AUTHENTICATION");
    expect(code("TOOL_DIAGNOSTICS_TRANSPORT")).toBe("CONNECTOR_TOOLS_UNREACHABLE");
    expect(code("TOOL_DIAGNOSTICS_UNSUPPORTED")).toBe("CONNECTOR_TOOLS_UNSUPPORTED");
    expect(code("TOOL_DIAGNOSTICS_LIMIT")).toBe("CONNECTOR_TOOLS_LIMIT");
    expect(code("TOOL_DIAGNOSTICS_UNKNOWN")).toBe("CONNECTOR_TOOLS_FAILED");
    expect(connectorToolsCode(new Error("boom"))).toBe("CONNECTOR_TOOLS_FAILED");
  });
});

async function fixture(lister: ConnectorToolLister) {
  const dir = await mkdtemp(path.join(tmpdir(), "amble-connector-tools-"));
  dirs.push(dir);
  const registry: McpServerRegistry = {};
  let oauthState: McpOauthStatus = { state: "connected" };
  let token: string | null = "Bearer oauth-access-token";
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
    oauth: {
      start: async () => oauthState,
      status: async () => oauthState,
      disconnect: async () => {
        oauthState = { state: "disconnected" };
      },
      authorizationHeader: async () => token,
    },
    listTools: lister,
  });
  return {
    connectors,
    registry,
    setToken: (value: string | null) => (token = value),
    setOauth: (value: McpOauthStatus) => (oauthState = value),
  };
}

describe("ConnectorsService.tools", () => {
  test("lists a key app's tools with the saved key as a header and never returns it", async () => {
    const calls: { url: string; headers?: Record<string, string> }[] = [];
    const f = await fixture(async (config) => {
      calls.push(config);
      return { tools: [{ name: "search_code", description: "Search code." }], partial: false };
    });
    await f.connectors.connect({ connectorId: "github", key: "ghp_secret_value" });
    const result = await f.connectors.tools("github");
    expect(result).toEqual({
      tools: [{ name: "search_code", description: "Search code." }],
      partial: false,
    });
    expect(calls).toEqual([
      {
        url: "https://api.githubcopilot.com/mcp/",
        headers: { Authorization: "Bearer ghp_secret_value" },
      },
    ]);
    expect(JSON.stringify(result)).not.toContain("ghp_secret_value");
  });

  test("an OAuth app uses the host's current sign-in, and a missing token is an auth failure", async () => {
    const headers: (Record<string, string> | undefined)[] = [];
    const f = await fixture(async (config) => {
      headers.push(config.headers);
      return { tools: [], partial: false };
    });
    await f.connectors.connect({ connectorId: "notion" });
    await expect(f.connectors.tools("notion")).resolves.toEqual({ tools: [], partial: false });
    expect(headers).toEqual([{ Authorization: "Bearer oauth-access-token" }]);
    f.setToken(null);
    await expect(f.connectors.tools("notion")).rejects.toEqual(
      new ConnectorToolsError("CONNECTOR_TOOLS_AUTHENTICATION"),
    );
  });

  test("an app that is not connected is refused before any request", async () => {
    let called = false;
    const f = await fixture(async () => {
      called = true;
      return { tools: [], partial: false };
    });
    await expect(f.connectors.tools("github")).rejects.toEqual(
      new ConnectorsError("CONNECTOR_NOT_CONNECTED"),
    );
    await f.connectors.connect({ connectorId: "notion" });
    f.setOauth({ state: "needs-sign-in" });
    await expect(f.connectors.tools("notion")).rejects.toEqual(
      new ConnectorsError("CONNECTOR_NOT_CONNECTED"),
    );
    expect(called).toBe(false);
  });

  test("an SSE server is unsupported by the reviewed reader", async () => {
    const f = await fixture(async () => ({ tools: [], partial: false }));
    await f.connectors.connect({ connectorId: "cloudinary-analysis" });
    await expect(f.connectors.tools("cloudinary-analysis")).rejects.toEqual(
      new ConnectorToolsError("CONNECTOR_TOOLS_UNSUPPORTED"),
    );
  });

  test("a hand-edited entry for another address is a conflict, not a listing", async () => {
    const f = await fixture(async () => ({ tools: [], partial: false }));
    await f.connectors.connect({ connectorId: "github", key: "ghp_secret_value" });
    f.registry["amble-connector-github"] = { type: "http", url: "https://elsewhere.test/mcp" };
    await expect(f.connectors.tools("github")).rejects.toEqual(
      new ConnectorsError("CONNECTOR_SERVER_CONFLICT"),
    );
  });

  test("a server saved at an app's former address is read there, not called a conflict", async () => {
    const urls: string[] = [];
    const f = await fixture(async (config) => {
      urls.push(config.url);
      return { tools: [], partial: false };
    });
    await f.connectors.connect({ connectorId: "mem0" });
    f.registry["amble-connector-mem0"] = { type: "http", url: "https://mcp.mem0.ai/mcp" };
    await expect(f.connectors.tools("mem0")).resolves.toEqual({ tools: [], partial: false });
    expect(urls).toEqual(["https://mcp.mem0.ai/mcp"]);
  });

  test("at most two listings run at once", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const f = await fixture(async () => {
      await gate;
      return { tools: [], partial: false };
    });
    await f.connectors.connect({ connectorId: "github", key: "ghp_secret_value" });
    const first = f.connectors.tools("github");
    const second = f.connectors.tools("github");
    await new Promise((resolve) => setTimeout(resolve, 10));
    await expect(f.connectors.tools("github")).rejects.toEqual(
      new ConnectorToolsError("CONNECTOR_TOOLS_LIMIT"),
    );
    release();
    await Promise.all([first, second]);
  });
});
