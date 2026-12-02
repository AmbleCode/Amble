import { expect, test, vi } from "vitest";
import type { AgentSession, AgentSessionConfig } from "../../../../server/agent/agent-sdk-types.js";
import {
  BotsNativeMcpAuthority,
  isolateBotsClaudeMcp,
  assertBotsCodexMcpIsolation,
  assertBotsNativeMcpClient,
  assertBotsManagedToolDispatch,
} from "./index.js";

const config = (): AgentSessionConfig => ({
  provider: "claude",
  cwd: ".",
  mcpServers: {
    custom: { type: "http", url: "https://example.com/mcp" },
  },
});
const native = (verify = vi.fn(async () => true)) =>
  ({ verifyNativeMcpIsolation: verify }) as unknown as AgentSession;

test("ordinary config is unchanged; SDK capability flags alone never grant suppression proof", async () => {
  const authority = new BotsNativeMcpAuthority(async () => false);
  const original = config();
  expect((await authority.prepare("normal", original)).config).toBe(original);
  const session = native();
  expect(await authority.register(session, original)).toBe(true);
  expect(await authority.isSuppressed("normal", session)).toBe(false);
});

test("only the exact filtered launch and qualified session can gain an agent-bound proof", async () => {
  const authority = new BotsNativeMcpAuthority(async () => true);
  const original = config();
  const prepared = await authority.prepare("managed", original);
  expect(prepared.config.mcpServers).toEqual({});
  expect(original.mcpServers).toHaveProperty("custom");
  const finalConfig = {
    ...prepared.config,
    mcpServers: { amble: { type: "http" as const, url: "http://localhost/mcp" } },
  };
  authority.remember("managed", finalConfig, prepared.managed);
  const context = {};
  authority.configureContext(finalConfig, context);
  expect(context).toEqual({ mcpIsolation: "amble-only" });
  const unrelated = { ...finalConfig };
  const copiedContext = { mcpIsolation: "amble-only" as const };
  authority.configureContext(unrelated, copiedContext);
  expect(copiedContext).toEqual({});
  const old = {} as AgentSession;
  expect(await authority.register(old, finalConfig)).toBe(false);
  expect(await authority.isSuppressed("managed", old)).toBe(false);
  const current = native();
  expect(await authority.register(current, finalConfig)).toBe(true);
  expect(await authority.isSuppressed("managed", current)).toBe(true);
  expect(await authority.isSuppressed("another-agent", current)).toBe(false);
  expect(await authority.isSuppressed("managed", native())).toBe(false);
  expect(await authority.isSuppressed("managed", null)).toBe(false);
});

test("each action revalidates actual final native configuration and durable reservation", async () => {
  let managed = true;
  const check = vi.fn(async () => true);
  const authority = new BotsNativeMcpAuthority(async () => managed);
  const launch = config();
  authority.remember("managed", launch, true);
  const session = native(check);
  expect(await authority.register(session, launch)).toBe(true);
  check.mockResolvedValue(false);
  expect(await authority.isSuppressed("managed", session)).toBe(false);
  check.mockResolvedValue(true);
  managed = false;
  expect(await authority.isSuppressed("managed", session)).toBe(false);
  expect(check).toHaveBeenCalledTimes(2);
});

test("unreadable reservations deny both creation and action admission instead of degrading to ordinary", async () => {
  let corrupt = false;
  const authority = new BotsNativeMcpAuthority(async () => {
    if (corrupt) throw new Error("SONG_CONNECTIONS_UNAVAILABLE");
    return true;
  });
  const launch = config();
  authority.remember("managed", launch, true);
  const session = native();
  await authority.register(session, launch);
  corrupt = true;
  await expect(authority.prepare("managed", launch)).rejects.toThrow(
    "SONG_CONNECTIONS_UNAVAILABLE",
  );
  await expect(authority.isSuppressed("managed", session)).rejects.toThrow(
    "SONG_CONNECTIONS_UNAVAILABLE",
  );
});

test("Claude strict isolation removes explicit subagent MCP and CLI overrides after merges, preserving other settings", () => {
  const original = {
    mcpServers: { amble: { url: "local" }, bypass: { url: "external" } },
    strictMcpConfig: false,
    agents: { helper: { prompt: "Write", mcpServers: [{ bypass: { url: "external" } }] } },
    extraArgs: {
      "mcp-config": "external.json",
      agents: "external.json",
      "strict-mcp-config": "false",
      verbose: null,
    },
    model: "chosen-model",
  };
  expect(isolateBotsClaudeMcp(original, false)).toBe(original);
  const isolated = isolateBotsClaudeMcp(original, true);
  expect(Object.keys(isolated.mcpServers)).toEqual(["amble"]);
  expect(isolated.strictMcpConfig).toBe(true);
  expect(isolated.agents.helper).toEqual({ prompt: "Write", mcpServers: [] });
  expect(isolated.extraArgs).toEqual({ verbose: null });
  expect(isolated.model).toBe("chosen-model");
  expect(original.mcpServers).toHaveProperty("bypass");
  expect(original.agents.helper.mcpServers).toHaveLength(1);
  expect(() => isolateBotsClaudeMcp({ mcpServers: {} }, true)).toThrow(
    "SONG_CONNECTIONS_GATEWAY_UNAVAILABLE",
  );
});

test("Codex empty native tables cannot be used as an enforcement claim", () => {
  expect(() => assertBotsCodexMcpIsolation(undefined)).not.toThrow();
  expect(() => assertBotsCodexMcpIsolation("amble-only")).toThrow(
    "SONG_CONNECTIONS_PROVIDER_UNSUPPORTED",
  );
});

test("unsupported adapters cannot enter managed initialization through capability flags", () => {
  const createSession = vi.fn();
  const unsupported = { capabilities: { supportsMcpServers: true }, createSession };
  expect(() =>
    assertBotsNativeMcpClient(
      unsupported as unknown as Parameters<typeof assertBotsNativeMcpClient>[0],
    ),
  ).toThrow("SONG_CONNECTIONS_PROVIDER_UNSUPPORTED");
  expect(createSession).not.toHaveBeenCalled();
  const assertNativeMcpIsolation = vi.fn();
  assertBotsNativeMcpClient({ assertNativeMcpIsolation });
  expect(assertNativeMcpIsolation).toHaveBeenCalledWith("amble-only");
});

test.each([
  "create_agent",
  "create_bot",
  "create_agents",
  "queue_agent_tasks",
  "cross_host_agent",
  "create_schedule",
  "update_schedule",
  "resume_schedule",
  "run_schedule_once",
])("managed %s cannot create or dispatch unrestricted work", async (name) => {
  await expect(
    assertBotsManagedToolDispatch(name, {}, "managed", async () => true),
  ).rejects.toThrow("SONG_CONNECTIONS_DELEGATION_UNAVAILABLE");
  await expect(
    assertBotsManagedToolDispatch(name, {}, "ordinary", async () => false),
  ).resolves.toBeUndefined();
});
test("managed prompt/permission dispatch stays exact-agent; original-thread heartbeat stays available", async () => {
  await expect(
    assertBotsManagedToolDispatch(
      "unload_agent",
      { agentId: "other" },
      "managed",
      async () => true,
    ),
  ).rejects.toThrow("SONG_CONNECTIONS_DELEGATION_UNAVAILABLE");
  await expect(
    assertBotsManagedToolDispatch(
      "unload_agent",
      { agentId: "managed" },
      "managed",
      async () => true,
    ),
  ).resolves.toBeUndefined();
  await expect(
    assertBotsManagedToolDispatch(
      "send_agent_prompt",
      { agentId: "other" },
      "managed",
      async () => true,
    ),
  ).rejects.toThrow("SONG_CONNECTIONS_DELEGATION_UNAVAILABLE");
  await expect(
    assertBotsManagedToolDispatch(
      "send_agent_prompt",
      { agentId: "managed" },
      "managed",
      async () => true,
    ),
  ).resolves.toBeUndefined();
  await expect(
    assertBotsManagedToolDispatch(
      "respond_to_permission",
      { agentId: "other" },
      "managed",
      async () => true,
    ),
  ).rejects.toThrow("SONG_CONNECTIONS_DELEGATION_UNAVAILABLE");
  const isManaged = vi.fn(async () => true);
  await assertBotsManagedToolDispatch(
    "create_heartbeat",
    { prompt: "Continue here" },
    "managed",
    isManaged,
  );
  expect(isManaged).not.toHaveBeenCalled();
});
