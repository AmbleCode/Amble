// The monthly API spending cap over a real daemon: every way of starting a turn, and restarts.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { experimental_createMCPClient } from "ai";
import { afterEach, expect, test } from "vitest";

import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";
import { getFullAccessConfig } from "./daemon-e2e/agent-configs.js";
import { DaemonClient } from "./test-utils/daemon-client.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createTestPaseoDaemon, type TestAmbleDaemon } from "./test-utils/paseo-daemon.js";

const REFUSAL = "Monthly API spending limit reached";
const cleanups: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

async function tempDir(prefix: string): Promise<string> {
  const dir = await createTempDir(prefix);
  cleanups.push(() => removeTempDir(dir));
  return dir;
}

/** A host whose ledger already holds `spentUsd` of reported cost this month. */
async function spentHome(spentUsd: number): Promise<string> {
  const root = await tempDir("spend-cap-home-");
  const ledger = path.join(root, ".paseo", "reply-costs");
  await mkdir(ledger, { recursive: true });
  const reply = {
    at: new Date().toISOString(),
    agentId: "earlier",
    title: null,
    provider: "codex",
    model: null,
    tokens: null,
    cache: null,
    cost: `$${spentUsd}`,
    costUsd: spentUsd,
  };
  await writeFile(path.join(ledger, "replies.jsonl"), `${JSON.stringify(reply)}\n`);
  return root;
}

async function start(paseoHomeRoot: string) {
  const daemon = await createTestPaseoDaemon({
    agentClients: createTestAgentClients(),
    paseoHomeRoot,
    cleanup: false,
  });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  await client.connect();
  await client.fetchAgents({ subscribe: {} });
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

async function transcript(client: DaemonClient, agentId: string): Promise<string> {
  return JSON.stringify((await client.fetchAgentTimeline(agentId)).entries);
}

async function refusedIn(client: DaemonClient, agentId: string): Promise<void> {
  await expect.poll(() => transcript(client, agentId), { timeout: 10_000 }).toContain(REFUSAL);
  // The refusal is the only thing the chat got back: the provider never answered.
  const replies = (await client.fetchAgentTimeline(agentId)).entries
    .map((entry) => entry.item)
    .filter((item) => item.type === "assistant_message");
  expect(replies.filter((item) => !item.text.includes(REFUSAL))).toEqual([]);
}

async function mcpAs(daemon: TestAmbleDaemon, callerAgentId: string) {
  const url = new URL(`http://127.0.0.1:${daemon.port}/_internal/mcp/agents`);
  url.searchParams.set("callerAgentId", callerAgentId);
  const client = await experimental_createMCPClient({
    transport: new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: daemon.mcpAuthorization(callerAgentId) } },
    }),
  });
  cleanups.push(() => client.close());
  return client;
}

test("a reached cap stops new chats, agent messages and schedules, also after a restart", async () => {
  const home = await spentHome(5);
  const cwd = await tempDir("spend-cap-cwd-");
  const first = await start(home);
  const sender = await first.client.createAgent({ ...getFullAccessConfig("codex"), cwd });
  const recipient = await first.client.createAgent({ ...getFullAccessConfig("codex"), cwd });
  await first.client.patchDaemonConfig({ monthlyApiLimitUsd: 1 });

  // A new chat with a first prompt.
  const created = await first.client.createAgent({
    ...getFullAccessConfig("codex"),
    cwd,
    initialPrompt: "Say hello",
  });
  await refusedIn(first.client, created.id);

  // One agent messaging another, through the agent tool.
  const mcp = await mcpAs(first.daemon, sender.id);
  const tools = await mcp.tools();
  // The message is accepted into the recipient's queue; its turn is what the cap refuses.
  await tools["send_agent_prompt"]!.execute!(
    { agentId: recipient.id, prompt: "Say hello", background: true },
    { toolCallId: "spend-cap", messages: [] },
  );
  await refusedIn(first.client, recipient.id);

  // A schedule that starts a new agent.
  const schedule = await first.client.scheduleCreate({
    prompt: "Say hello",
    cadence: { type: "cron", expression: "0 0 1 1 *", timezone: "UTC" },
    target: { type: "new-agent", config: { provider: "codex", cwd } },
    runOnCreate: false,
  });
  const run = await first.client.scheduleRunOnce({ id: schedule.schedule!.id });
  await expect
    .poll(
      async () =>
        JSON.stringify((await first.client.scheduleInspect({ id: run.schedule!.id })).schedule),
      { timeout: 20_000 },
    )
    .toContain(REFUSAL);
  await first.stop();

  const second = await start(home);
  const later = await second.client.createAgent({
    ...getFullAccessConfig("codex"),
    cwd,
    initialPrompt: "Say hello",
  });
  await refusedIn(second.client, later.id);

  // Raising the cap lets the next turn run.
  await second.client.patchDaemonConfig({ monthlyApiLimitUsd: 100 });
  const allowed = await second.client.createAgent({
    ...getFullAccessConfig("codex"),
    cwd,
    initialPrompt: "Say hello",
  });
  await second.client.waitForFinish(allowed.id);
  expect(await transcript(second.client, allowed.id)).not.toContain(REFUSAL);
  expect(await transcript(second.client, allowed.id)).toContain('"assistant_message"');
}, 120_000);
