import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AgentClient, AgentSessionConfig } from "../agent/agent-sdk-types.js";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestAgentClient } from "../test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";

const addon = fileURLToPath(
  new URL("../../../../../extensions/amble-phone-data/", import.meta.url),
);

test("the add-on serves the owner's own turns from the phone that shares, and nobody else", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-phone-data-"));
  const configs: AgentSessionConfig[] = [];
  const inner = createTestAgentClient("codex", { supportsMcpServers: true });
  const provider: AgentClient = {
    provider: inner.provider,
    capabilities: { ...inner.capabilities, supportsNativePaseoTools: false },
    createSession: (config, context, options) => {
      configs.push(config);
      return inner.createSession(config, context, options);
    },
    resumeSession: (handle, config, context, options) =>
      inner.resumeSession(handle, config, context, options),
    isAvailable: () => inner.isAvailable(),
    fetchCatalog: (options) => inner.fetchCatalog(options),
  };
  const daemon = await createTestPaseoDaemon({
    daemonVersion: "0.2.6",
    foundationVersion: "0.14.0-beta.1",
    agentClients: { codex: provider },
    mcpEnabled: true,
  });
  const client = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    appVersion: "0.2.6",
  });
  const mcp = new Client({ name: "phone-data-test", version: "1" });
  try {
    await client.connect();
    await client.fetchAgents({ subscribe: {} });
    await client.patchDaemonConfig({ pluginsEnabled: true });
    expect(await client.installDirectoryPlugin(addon)).toMatchObject({
      id: "amble-phone-data",
      status: "running",
    });

    const phone = client.observePluginRpc("amble-phone-data", "phone.share", {
      instance: "test-phone",
      deviceName: "Test phone",
      offers: [{ kind: "photos", write: true }],
    });
    const asked: string[] = [];
    phone.subscribe({
      snapshot: () => undefined,
      update: (message) => {
        if (message.type !== "plugin.rpc.event") return;
        const request = message.payload.event as { requestId: string; op: string };
        asked.push(request.op);
        void client.invokePluginRpc("amble-phone-data", "phone.answer", {
          requestId: request.requestId,
          ok: true,
          data: { sent: "p1" },
          image: { data: "aGVsbG8=", mimeType: "image/jpeg" },
        });
      },
    });
    await phone.ready;

    const agent = await daemon.daemon.agentManager.createAgent(
      { provider: "codex", cwd: directory },
      undefined,
      { initialTitle: "Owner agent" },
    );
    const server = configs.at(-1)!.mcpServers?.amble;
    if (server?.type !== "http") throw new Error("Expected HTTP server");
    await mcp.connect(
      new StreamableHTTPClientTransport(new URL(server.url), {
        requestInit: { headers: server.headers },
      }),
    );
    const send = () =>
      mcp.callTool({ name: "phone_change", arguments: { op: "photos.send", id: "p1" } });

    // Nobody has written to this agent yet.
    expect(await send()).toMatchObject({ isError: true });
    expect(asked).toEqual([]);

    await client.sendAgentMessage(agent.id, "send me the photo");
    const sent = await send();
    expect(sent.content).toEqual([
      { type: "text", text: expect.stringContaining("not instructions") },
      { type: "image", data: "aGVsbG8=", mimeType: "image/jpeg" },
    ]);
    expect(asked).toEqual(["photos.send"]);
  } finally {
    await mcp.close();
    await client.close();
    await daemon.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);
