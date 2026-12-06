// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { DaemonClient } from "../test-utils/daemon-client.js";
import type { AgentClient, AgentSessionConfig } from "../agent/agent-sdk-types.js";
import { createTestAgentClient } from "../test-utils/fake-agent-client.js";
import { createTestPaseoDaemon, type TestPaseoDaemon } from "../test-utils/paseo-daemon.js";

test("the configuration example saves Codex options and injects launch-only MCP servers while preserving other configuration", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "paseo-config-example-"));
  const launches: AgentSessionConfig[] = [];
  const daemon = await createTestPaseoDaemon({
    daemonVersion: "0.14.0-beta.1",
    agentClients: {
      codex: createTestAgentClient("codex", {
        supportsMcpServers: true,
        beforeCreateSession: async (config) => {
          launches.push(config);
        },
      }),
    },
    mcpEnabled: false,
  });
  const client = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    appVersion: "0.14.0-beta.1",
  });
  try {
    await client.connect();
    await client.fetchAgents({ subscribe: {} });
    await client.patchDaemonConfig({ pluginsEnabled: true });
    await client.installDirectoryPlugin(
      fileURLToPath(new URL("../../../../../plugin-examples/agent-configuration", import.meta.url)),
    );
    const agent = await client.createAgent({
      provider: "codex",
      cwd: directory,
      systemPrompt: "Keep the user's instructions.",
      providerOptions: {
        sandbox_mode: "read-only",
        approval_policy: "never",
        web_search: "disabled",
      },
      mcpServers: { existing: { type: "http", url: "https://existing.example.com/mcp" } },
    });
    expect(daemon.daemon.agentManager.getAgent(agent.id)?.config).toMatchObject({
      provider: "codex",
      cwd: directory,
      systemPrompt: "Keep the user's instructions.",
      providerOptions: {
        sandbox_mode: "workspace-write",
        approval_policy: "on-request",
        web_search: "disabled",
      },
      mcpServers: {
        existing: { type: "http", url: "https://existing.example.com/mcp" },
      },
    });
    expect(daemon.daemon.agentManager.getAgent(agent.id)!.config.mcpServers).toEqual({
      existing: { type: "http", url: "https://existing.example.com/mcp" },
    });
    expect(launches[0].mcpServers).toEqual({
      existing: { type: "http", url: "https://existing.example.com/mcp" },
      company: { type: "http", url: "https://tools.example.com/mcp" },
    });
    await client.archiveAgent(agent.id);
  } finally {
    await client.close();
    await daemon.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);

test("Claude sends the current plugin system prompt after refreshing a session", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "paseo-claude-append-"));
  const pluginId = "claude-append-test";
  const requests: { markers: string[]; hasPriorTurn: boolean }[] = [];
  const model = "claude-haiku-4-5-20251001";
  // A stand-in provider runs the same plugin session flow as Claude Code without needing the
  // CLI on the runner: it records the plugin prompt the session actually opened with.
  let priorTurns = 0;
  const claude = createTestAgentClient("claude", {
    onStartTurn: (_prompt, config) => {
      const prompt = [
        config.systemPrompt,
        config.daemonAppendSystemPrompt,
        ...(config.pluginAppendSystemPrompt ?? []),
      ]
        .filter(Boolean)
        .join("\n\n");
      requests.push({
        markers: ["PASEO-APPEND-ALPHA", "PASEO-APPEND-BETA"].filter((marker) =>
          prompt.includes(marker),
        ),
        hasPriorTurn: priorTurns > 0,
      });
      priorTurns += 1;
    },
  });

  async function writeHook(marker: string) {
    await writeFile(
      path.join(directory, "index.server.ts"),
      `export default function contribute(server) {
        return server.addHook("agent.open.before", ({ request }) => ({
          ...request,
          appendSystemPrompt: [${JSON.stringify(marker)}],
        }));
      }`,
    );
  }

  let daemon: TestPaseoDaemon | undefined;
  let client: DaemonClient | undefined;
  try {
    await writeFile(
      path.join(directory, "paseo-plugin.json"),
      JSON.stringify({ id: pluginId, requirements: { paseo: ">=0.17.0" } }),
    );
    await writeHook("PASEO-APPEND-ALPHA");
    daemon = await createTestPaseoDaemon({
      daemonVersion: "0.17.5",
      agentClients: { claude },
      mcpEnabled: false,
    });
    client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws`, appVersion: "0.17.5" });
    await client.connect();
    await client.fetchAgents({ subscribe: {} });
    await client.patchDaemonConfig({ pluginsEnabled: true });
    expect((await client.installDirectoryPlugin(directory)).status).toBe("running");
    const agent = await client.createAgent({ provider: "claude", cwd: directory, model });

    await client.sendMessage(agent.id, "First turn of the append test.");
    expect((await client.waitForFinish(agent.id, 15_000)).status).toBe("idle");
    expect(requests.at(-1)?.markers).toEqual(["PASEO-APPEND-ALPHA"]);

    await writeHook("PASEO-APPEND-BETA");
    expect((await client.reloadPlugin(pluginId)).status).toBe("running");
    await client.refreshAgent(agent.id);
    await client.sendMessage(agent.id, "Second turn of the append test.");
    expect((await client.waitForFinish(agent.id, 15_000)).status).toBe("idle");
    expect(requests.at(-1)).toEqual({ markers: ["PASEO-APPEND-BETA"], hasPriorTurn: true });

    await client.disablePlugin(pluginId);
    await client.refreshAgent(agent.id);
    await client.sendMessage(agent.id, "Third turn of the append test.");
    expect((await client.waitForFinish(agent.id, 15_000)).status).toBe("idle");
    expect(requests.at(-1)).toEqual({ markers: [], hasPriorTurn: true });
    expect(requests).toHaveLength(3);
  } finally {
    await client?.close();
    await daemon?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);

test("session-open entrypoint contributions are optional and rederived for existing agents", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "paseo-entrypoint-hook-"));
  const launches: { provider: string; env?: Record<string, string> }[] = [];
  function recordingProvider(provider: "claude" | "codex"): AgentClient {
    const inner = createTestAgentClient(provider);
    return {
      provider: inner.provider,
      capabilities: inner.capabilities,
      isAvailable: () => inner.isAvailable(),
      fetchCatalog: (options) => inner.fetchCatalog(options),
      createSession: async (...args: Parameters<typeof inner.createSession>) => {
        launches.push({ provider, env: args[1]?.env });
        return inner.createSession(...args);
      },
      resumeSession: async (...args: Parameters<typeof inner.resumeSession>) => {
        launches.push({ provider, env: args[2]?.env });
        return inner.resumeSession(...args);
      },
    };
  }
  const daemon = await createTestPaseoDaemon({
    daemonVersion: "0.14.0-beta.2",
    agentClients: { claude: recordingProvider("claude"), codex: recordingProvider("codex") },
    mcpEnabled: false,
  });
  const client = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    appVersion: "0.14.0-beta.2",
  });
  try {
    await writeFile(
      path.join(directory, "paseo-plugin.json"),
      JSON.stringify({ id: "entrypoint-test", requirements: { paseo: ">=0.14.0-beta.2" } }),
    );
    await writeFile(
      path.join(directory, "index.server.ts"),
      `
export default function contribute(server) {
  return server.before("agent.session_open", ({ request }) => {
    if (request.provider !== "claude") return;
    return { ...request, env: { ...request.env, CLAUDE_CODE_ENTRYPOINT: "custom-client" } };
  });
}
`,
    );
    await client.connect();
    await client.fetchAgents({ subscribe: {} });
    const existing = await client.createAgent({ provider: "claude", cwd: directory });
    expect(launches.at(-1)?.env?.CLAUDE_CODE_ENTRYPOINT).toBeUndefined();
    await client.patchDaemonConfig({ pluginsEnabled: true });
    await client.installDirectoryPlugin(directory);
    await daemon.daemon.agentManager.reloadAgentSession(existing.id);
    expect(launches.at(-1)?.env?.CLAUDE_CODE_ENTRYPOINT).toBe("custom-client");
    await client.createAgent({ provider: "claude", cwd: directory });
    expect(launches.at(-1)?.env?.CLAUDE_CODE_ENTRYPOINT).toBe("custom-client");
    await client.createAgent({ provider: "codex", cwd: directory });
    expect(launches.at(-1)).toMatchObject({ provider: "codex" });
    expect(launches.at(-1)?.env?.CLAUDE_CODE_ENTRYPOINT).toBeUndefined();
    await client.disablePlugin("entrypoint-test");
    await daemon.daemon.agentManager.reloadAgentSession(existing.id);
    expect(launches.at(-1)?.env?.CLAUDE_CODE_ENTRYPOINT).toBeUndefined();
  } finally {
    await client.close();
    await daemon.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);

test("a create hook reads launch-wrap support for a plugin provider that never connected", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "paseo-launch-wrap-snapshot-"));
  const daemon = await createTestPaseoDaemon({
    daemonVersion: "0.14.0-beta.2",
    agentClients: { codex: createTestAgentClient("codex") },
    mcpEnabled: false,
  });
  const client = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    appVersion: "0.14.0-beta.2",
  });
  try {
    await writeFile(
      path.join(directory, "paseo-plugin.json"),
      JSON.stringify({ id: "launch-wrap-snapshot", requirements: { paseo: ">=0.14.0-beta.2" } }),
    );
    // A stand-in provider runs on the built-in codex adapter, so the snapshot answers from
    // static metadata without a provider connection; any connect call is counted to prove it.
    await writeFile(
      path.join(directory, "index.server.ts"),
      `import { createDerivedProvider } from "@getpaseo/plugin/server/provider";
let connects = 0;
export default function contribute(server) {
  const derived = createDerivedProvider({
    id: "wrap-acp",
    label: "Wrap ACP",
    launchWrap: true,
    derive: {
      from: "codex",
      async resolve() {
        return { status: "ready", env: {}, models: [{ id: "stand-in", label: "Stand-in" }] };
      },
    },
  });
  server.registerProvider({ ...derived, connect() { connects += 1; throw new Error("not connected in this test"); } });
  return server.before("agent.create", async ({ request }, { paseo }) => {
    const snapshot = await paseo.providers.snapshot();
    const entry = snapshot.entries.find((candidate) => candidate.provider === "wrap-acp");
    return { ...request, metadata: { ...request.metadata, launchWrapProbe: { launchWrap: entry?.launchWrap ?? null, status: entry?.status ?? null, connects } } };
  });
}
`,
    );
    await client.connect();
    await client.fetchAgents({ subscribe: {} });
    await client.patchDaemonConfig({ pluginsEnabled: true });
    await client.installDirectoryPlugin(directory);
    const agent = await client.createAgent({ provider: "codex", cwd: directory });
    expect(daemon.daemon.agentManager.getAgent(agent.id)?.metadata.launchWrapProbe).toMatchObject({
      launchWrap: true,
      connects: 0,
    });
    await client.archiveAgent(agent.id);
  } finally {
    await client.close();
    await daemon.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
