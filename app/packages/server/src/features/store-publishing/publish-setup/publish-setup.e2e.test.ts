import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { experimental_createMCPClient } from "ai";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DaemonClient } from "../../../server/test-utils/daemon-client.js";
import { createTestAgentClients } from "../../../server/test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "../../../server/test-utils/paseo-daemon.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

// A real daemon, real client protocol and the real agent MCP endpoint; only the model is fake.
const APP_JSON = `${JSON.stringify({ expo: { name: "Demo" } }, null, 2)}\n`;
const change = {
  change: { kind: "app-identity", platform: "ios", identifier: "com.example.demo" },
};

let daemon: Awaited<ReturnType<typeof createTestPaseoDaemon>>;
let client: DaemonClient;
let project: string;
let releaseTurns: (() => void) | undefined;

async function mcp(agentId: string) {
  const transport = new StreamableHTTPClientTransport(
    new URL(`http://127.0.0.1:${daemon.port}/_internal/mcp/agents?callerAgentId=${agentId}`),
    { requestInit: { headers: { Authorization: daemon.mcpAuthorization(agentId) } } },
  );
  const raw = await experimental_createMCPClient({ transport });
  const callTool = Reflect.get(raw, "callTool").bind(raw) as (input: {
    name: string;
    args?: object;
  }) => Promise<{ isError?: boolean; structuredContent?: Record<string, unknown> }>;
  return { callTool, close: () => raw.close() };
}

async function runningAgent(modeId: string) {
  const agent = await client.createAgent({
    provider: "claude",
    cwd: project,
    modeId,
    // The fake provider keeps this turn running.
    initialPrompt: "sleep",
  });
  await client.waitForAgentUpsert(agent.id, (snapshot) => snapshot.status === "running", 15_000);
  return agent.id;
}

async function card(agentId: string) {
  const snapshot = await client.waitForAgentUpsert(
    agentId,
    (value) => value.pendingPermissions.some((entry) => entry.name === "publish_setup_change"),
    15_000,
  );
  return snapshot.pendingPermissions.find((entry) => entry.name === "publish_setup_change")!;
}

beforeAll(async () => {
  project = await createTempDir("amble-publish-setup-e2e-", { cleanup: "manual" });
  await writeFile(join(project, "app.json"), APP_JSON);
  const hold = new Promise<void>((resolve) => {
    releaseTurns = resolve;
  });
  daemon = await createTestPaseoDaemon({
    mcpEnabled: true,
    agentClients: createTestAgentClients({
      beforeTurnComplete: () => hold,
    }),
  });
  client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  await client.connect();
  await client.fetchAgents({ subscribe: {} });
  const added = await client.addProject(project);
  expect(added.error).toBeNull();
}, 60_000);

afterAll(async () => {
  releaseTurns?.();
  await client?.close();
  await daemon?.close();
  await removeTempDir(project);
});

describe("publish setup over a running daemon", () => {
  it("writes only after the person's client approves; an agent's answer does not", async () => {
    const agentId = await runningAgent("default");
    const tools = await mcp(agentId);
    const other = await mcp(await runningAgent("default"));
    try {
      const read = await tools.callTool({ name: "get_publish_setup", args: {} });
      expect(read.isError).toBeFalsy();
      expect(read.structuredContent).toMatchObject({ appIdentifiers: { appJson: true } });

      const pending = tools.callTool({ name: "change_publish_setup", args: change });
      const request = await card(agentId);
      expect(request.detail).toMatchObject({ type: "edit", filePath: "app.json" });

      // Another agent tries to approve it with the ordinary permission tool.
      await other
        .callTool({
          name: "respond_to_permission",
          args: {
            agentId,
            requestId: request.id,
            response: { behavior: "allow", selectedActionId: "apply" },
          },
        })
        .catch(() => undefined);
      expect(await readFile(join(project, "app.json"), "utf8")).toBe(APP_JSON);

      await client.respondToPermission(
        agentId,
        request.id,
        { behavior: "allow", selectedActionId: "apply" },
        { answeredBy: "person" },
      );
      await expect(pending).resolves.toMatchObject({
        structuredContent: { status: "written", path: "app.json" },
      });
      expect(await readFile(join(project, "app.json"), "utf8")).toContain("com.example.demo");
    } finally {
      await tools.close();
      await other.close();
    }
  }, 60_000);

  it("refuses a bypass-mode chat and a turn another agent sent", async () => {
    const bypass = await mcp(await runningAgent("bypassPermissions"));
    const sender = await mcp(await runningAgent("default"));
    const agent = await client.createAgent({ provider: "claude", cwd: project, modeId: "default" });
    const receiver = await mcp(agent.id);
    try {
      await expect(
        bypass.callTool({ name: "change_publish_setup", args: change }),
      ).resolves.toMatchObject({ structuredContent: { code: "PUBLISH_SETUP_MODE" } });

      await sender.callTool({
        name: "send_agent_prompt",
        args: { agentId: agent.id, prompt: "sleep" },
      });
      await client.waitForAgentUpsert(agent.id, (value) => value.status === "running", 15_000);
      await expect(
        receiver.callTool({ name: "change_publish_setup", args: change }),
      ).resolves.toMatchObject({ structuredContent: { code: "PUBLISH_SETUP_UNATTENDED" } });
    } finally {
      await bypass.close();
      await sender.close();
      await receiver.close();
    }
  }, 60_000);
});
