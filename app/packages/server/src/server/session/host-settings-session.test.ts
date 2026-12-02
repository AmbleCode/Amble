import { mkdtemp } from "node:fs/promises";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { McpOauthService, McpOauthStore } from "../../features/mcp/mcp-oauth/index.js";
import { HostSettingsSession } from "./host-settings-session.js";
import type { SessionOutboundMessage } from "../messages.js";

async function setup(options: { canManage: boolean; oauth?: boolean }) {
  const dir = await mkdtemp(path.join(tmpdir(), "host-settings-"));
  const store = new McpOauthStore(path.join(dir, "tokens.json"));
  const opened: string[] = [];
  const mcpOauth =
    options.oauth === false
      ? undefined
      : new McpOauthService({
          store,
          openUrl: async (url) => void opened.push(url),
          fetch: async (url) => {
            if (url.includes("oauth-authorization-server"))
              return {
                status: 200,
                headers: {},
                body: JSON.stringify({
                  authorization_endpoint: "https://mcp.example.com/authorize",
                  token_endpoint: "https://mcp.example.com/token",
                  registration_endpoint: "https://mcp.example.com/register",
                }),
              };
            if (url.endsWith("/register"))
              return { status: 200, headers: {}, body: JSON.stringify({ client_id: "c" }) };
            return { status: 404, headers: {}, body: "" };
          },
        });
  const emitted: SessionOutboundMessage[] = [];
  const servers = {
    docs: { type: "http" as const, url: "https://mcp.example.com/v1" },
    local: { type: "stdio" as const, command: "node" },
  };
  const session = new HostSettingsSession({
    paseoHome: dir,
    daemonConfigStore: { get: () => ({ mcp: { servers } }) } as never,
    mcpOauth,
    emit: (message) => void emitted.push(message),
    canManage: () => options.canManage,
  });
  return { session, emitted, store, opened, mcpOauth, dir };
}

const manage = (action: "start" | "status" | "disconnect", name: string) =>
  ({ type: "mcp.oauth.manage.request", requestId: "r1", action, name }) as const;

describe("mcp.oauth.manage", () => {
  it("refuses a caller without computer management and does nothing", async () => {
    const { session, emitted, opened } = await setup({ canManage: false });
    await session.handle(manage("start", "docs"));
    expect(opened).toEqual([]);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]?.type).toBe("rpc_error");
  });

  it("starts sign-in from the saved URL and opens the host browser", async () => {
    const { session, emitted, opened, mcpOauth } = await setup({ canManage: true });
    await session.handle(manage("start", "docs"));
    expect(emitted[0]).toMatchObject({
      type: "mcp.oauth.manage.response",
      payload: { name: "docs", state: "pending" },
    });
    expect(new URL(opened[0]!).origin).toBe("https://mcp.example.com");
    mcpOauth?.dispose();
  });

  it("refuses a stdio server and an unknown name", async () => {
    const { session, emitted } = await setup({ canManage: true });
    await session.handle(manage("start", "local"));
    await session.handle(manage("start", "missing"));
    for (const message of emitted)
      expect(message).toMatchObject({
        payload: { state: "failed", errorCode: "MCP_OAUTH_NOT_REMOTE" },
      });
  });

  it("disconnect deletes the stored token", async () => {
    const { session, emitted, store } = await setup({ canManage: true });
    await store.set("docs", {
      serverUrl: "https://mcp.example.com/v1",
      tokenEndpoint: "https://mcp.example.com/token",
      clientId: "c",
      accessToken: "secret",
    });
    await session.handle(manage("disconnect", "docs"));
    expect(await store.get("docs")).toBeNull();
    expect(emitted[0]).toMatchObject({ payload: { state: "disconnected" } });
  });

  it("reports unavailable when the host has no OAuth service, and the list omits states", async () => {
    const { session, emitted } = await setup({ canManage: true, oauth: false });
    await session.handle(manage("start", "docs"));
    expect(emitted[0]).toMatchObject({
      payload: { state: "failed", errorCode: "MCP_OAUTH_UNAVAILABLE" },
    });
    await session.handle({ type: "mcp.registry.list.request", requestId: "r2" });
    expect((emitted[1] as { payload: Record<string, unknown> }).payload.oauth).toBeUndefined();
  });

  it("lists sign-in state for remote servers only and never a token", async () => {
    const { session, emitted, store } = await setup({ canManage: true });
    await store.set("docs", {
      serverUrl: "https://mcp.example.com/v1",
      tokenEndpoint: "https://mcp.example.com/token",
      clientId: "c",
      accessToken: "secret-token",
    });
    await session.handle({ type: "mcp.registry.list.request", requestId: "r3" });
    const payload = (emitted[0] as { payload: { oauth?: Record<string, string> } }).payload;
    expect(payload.oauth).toEqual({ docs: "connected" });
    expect(JSON.stringify(emitted)).not.toContain("secret-token");
  });

  it("does not report a token issued for another saved URL as connected", async () => {
    const { session, emitted, store } = await setup({ canManage: true });
    await store.set("docs", {
      serverUrl: "https://old.example.com/v1",
      tokenEndpoint: "https://old.example.com/token",
      clientId: "c",
      accessToken: "stale-token",
    });
    await session.handle({ type: "mcp.registry.list.request", requestId: "r4" });
    const payload = (emitted[0] as { payload: { oauth?: Record<string, string> } }).payload;
    expect(payload.oauth).toEqual({ docs: "needs-sign-in" });
  });
});

describe("dangerous-command policy", () => {
  afterEach(() => vi.unstubAllEnvs());

  const policyFile = (dir: string) => path.join(dir, "dangerous-commands.json");

  it("refuses a caller without computer management", async () => {
    const { session, emitted } = await setup({ canManage: false });
    await session.handle({ type: "dangerous.commands.get_policy.request", requestId: "d1" });
    expect(emitted[0]).toMatchObject({
      type: "rpc_error",
      payload: {
        code: "DANGEROUS_COMMAND_POLICY_DENIED",
        requestType: "dangerous.commands.get_policy.request",
      },
    });
  });

  it("reports the default, then saves a mode and preserves the rest of the file", async () => {
    const { session, emitted, dir } = await setup({ canManage: true });
    await session.handle({ type: "dangerous.commands.get_policy.request", requestId: "d2" });
    expect(emitted[0]).toMatchObject({
      type: "dangerous.commands.get_policy.response",
      payload: {
        policy: {
          effectiveMode: "floor",
          savedMode: null,
          fileState: "missing",
          environmentOverride: null,
        },
      },
    });
    writeFileSync(
      policyFile(dir),
      JSON.stringify({ mode: "floor", allowRules: ["shutdown"], future: true }),
    );
    await session.handle({
      type: "dangerous.commands.set_policy.request",
      requestId: "d3",
      mode: "off",
    });
    expect(emitted[1]).toMatchObject({
      type: "dangerous.commands.set_policy.response",
      payload: { policy: { effectiveMode: "off", savedMode: "off", allowRules: ["shutdown"] } },
    });
    expect(JSON.parse(readFileSync(policyFile(dir), "utf8"))).toEqual({
      mode: "off",
      allowRules: ["shutdown"],
      future: true,
    });
  });

  it("reports an unreadable file and refuses to overwrite it", async () => {
    const { session, emitted, dir } = await setup({ canManage: true });
    writeFileSync(policyFile(dir), "{not json");
    await session.handle({ type: "dangerous.commands.get_policy.request", requestId: "d4" });
    expect(emitted[0]).toMatchObject({
      payload: { policy: { effectiveMode: "floor", fileState: "unreadable" } },
    });
    await session.handle({
      type: "dangerous.commands.set_policy.request",
      requestId: "d5",
      mode: "off",
    });
    expect(emitted[1]).toMatchObject({
      type: "rpc_error",
      payload: { code: "DANGEROUS_COMMAND_POLICY_UNREADABLE" },
    });
    expect(readFileSync(policyFile(dir), "utf8")).toBe("{not json");
  });

  it("refuses a write the environment variable overrides", async () => {
    vi.stubEnv("AMBLE_DANGEROUS_COMMAND_FLOOR", "off");
    const { session, emitted, dir } = await setup({ canManage: true });
    await session.handle({
      type: "dangerous.commands.set_policy.request",
      requestId: "d6",
      mode: "floor",
    });
    expect(emitted[0]).toMatchObject({
      type: "rpc_error",
      payload: { code: "DANGEROUS_COMMAND_POLICY_ENVIRONMENT_OVERRIDE" },
    });
    expect(() => readFileSync(policyFile(dir), "utf8")).toThrow();
  });
});
