// `/busy queue` messages survive a host restart: sent once, in order, and Stop keeps holding them.
// Typed app messages name their own behaviour, so the saved default applies to senders that do not:
// here a tool client calling send_agent_prompt.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, expect, test } from "vitest";

import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";
import { DaemonClient } from "./test-utils/daemon-client.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "./test-utils/paseo-daemon.js";

const cleanups: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

async function tempDir(prefix: string): Promise<string> {
  const dir = await createTempDir(prefix);
  cleanups.push(() => removeTempDir(dir));
  return dir;
}

async function start(paseoHomeRoot: string) {
  const daemon = await createTestPaseoDaemon({
    agentClients: createTestAgentClients(),
    paseoHomeRoot,
    cleanup: false,
  });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  await client.connect();
  let open = true;
  const stop = async () => {
    if (!open) return;
    open = false;
    await client.close();
    await daemon.close();
  };
  cleanups.push(stop);
  return { daemon, client, stop };
}

async function sentTexts(client: DaemonClient, agentId: string): Promise<string> {
  const { entries } = await client.fetchAgentTimeline(agentId);
  return entries
    .flatMap((entry) => (entry.item.type === "user_message" ? [entry.item.text] : []))
    .join("\n");
}

/** A chat held in a running turn by a permission question, with `/busy queue` saved. */
async function busyChat(home: string) {
  const host = await start(home);
  const agent = await host.client.createAgent({
    provider: "codex",
    modeId: "auto",
    cwd: await tempDir("busy-queue-cwd-"),
  });
  await host.client.sendAgentMessage(agent.id, "/busy queue");
  await host.client.sendAgentMessage(agent.id, 'Run printf "ok" > permission.txt');
  await expect
    .poll(async () => (await host.client.fetchAgent(agent.id))?.agent.pendingPermissions.length, {
      timeout: 20_000,
    })
    .toBe(1);
  const tools = new Client({ name: "busy-queue-test", version: "1.0.0" });
  await tools.connect(
    new StreamableHTTPClientTransport(
      new URL(`http://127.0.0.1:${host.daemon.port}/_internal/mcp/agents`),
      { requestInit: { headers: { Authorization: host.daemon.ownerMcpAuthorization } } },
    ),
  );
  for (const prompt of ["queued-first", "queued-second"]) {
    const sent = await tools.callTool({
      name: "send_agent_prompt",
      arguments: { agentId: agent.id, prompt },
    });
    expect(JSON.stringify(sent)).toContain("queued");
    expect(sent.isError).not.toBe(true);
  }
  await tools.close();
  expect(await sentTexts(host.client, agent.id)).not.toContain("queued-");
  return { ...host, agentId: agent.id };
}

function deliveries(texts: string): string[] {
  return texts.match(/queued-[a-z]+/g) ?? [];
}

test("queued messages are sent once, in order, after a restart", async () => {
  const home = await tempDir("busy-queue-home-");
  const first = await busyChat(home);
  await first.stop();

  const second = await start(home);
  await expect
    .poll(async () => deliveries(await sentTexts(second.client, first.agentId)), {
      timeout: 30_000,
    })
    .toEqual(["queued-first", "queued-second"]);
  await second.client.waitForFinish(first.agentId);
  await second.stop();

  const third = await start(home);
  // Another start sends nothing again.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  expect(deliveries(await sentTexts(third.client, first.agentId))).toEqual([
    "queued-first",
    "queued-second",
  ]);
}, 180_000);

test("Stop holds the queue across a restart until the next message", async () => {
  const home = await tempDir("busy-queue-stop-home-");
  const first = await busyChat(home);
  await first.client.cancelAgent(first.agentId);
  await first.client.waitForFinish(first.agentId);
  await first.stop();

  const second = await start(home);
  await new Promise((resolve) => setTimeout(resolve, 2000));
  expect(deliveries(await sentTexts(second.client, first.agentId))).toEqual([]);
  await second.client.sendAgentMessage(first.agentId, "carry on");
  await expect
    .poll(async () => deliveries(await sentTexts(second.client, first.agentId)), {
      timeout: 30_000,
    })
    .toEqual(["queued-first", "queued-second"]);
}, 180_000);
