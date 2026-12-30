// A nudge held for quiet hours reaches its chat after the host restarts, without a prompt.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";

import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";
import { getFullAccessConfig } from "./daemon-e2e/agent-configs.js";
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

async function transcript(client: DaemonClient, agentId: string): Promise<string> {
  return JSON.stringify((await client.fetchAgentTimeline(agentId)).entries);
}

test("a held nudge saved before a restart is shown once", async () => {
  const home = await tempDir("held-nudge-home-");
  const cwd = await tempDir("held-nudge-cwd-");
  const first = await start(home);
  const agent = await first.client.createAgent({
    ...getFullAccessConfig("codex"),
    cwd,
    initialPrompt: "Say hello",
  });
  await first.client.waitForFinish(agent.id);
  await first.stop();

  const past = new Date(Date.now() - 60_000).toISOString();
  const directory = path.join(home, ".paseo", "proactive-nudges");
  await mkdir(directory, { recursive: true });
  const matter = {
    id: "0b3f1d0a-7c2e-4a8b-9c55-1f2a3b4c5d6e",
    key: `${agent.id}\u0000invoice`,
    agentId: agent.id,
    title: "Invoice",
    evidenceKey: "inbox:1",
    evidenceSummary: "An invoice is waiting.",
    preparation: "Drafted the reply.",
    fingerprint: "f",
    state: "open",
    heldUntil: past,
    sendWhenDue: true,
    createdAt: past,
    updatedAt: past,
  };
  await writeFile(path.join(directory, "matters.json"), JSON.stringify({ matters: [matter] }));

  const second = await start(home);
  await expect
    .poll(() => transcript(second.client, agent.id), { timeout: 20_000 })
    .toContain("Nudge: Invoice");
  await second.stop();

  const third = await start(home);
  // Another start sends nothing: the matter is saved as shown.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  expect((await transcript(third.client, agent.id)).split("Nudge: Invoice")).toHaveLength(2);
}, 120_000);
