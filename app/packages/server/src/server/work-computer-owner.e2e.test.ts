// Real daemon, real agent tool and real client messages: the computer learns whose agent asks.
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { experimental_createMCPClient } from "ai";
import { afterEach, expect, test } from "vitest";

import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";
import { getFullAccessConfig } from "./daemon-e2e/agent-configs.js";
import { DaemonClient } from "./test-utils/daemon-client.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createTestPaseoDaemon, type TestAmbleDaemon } from "./test-utils/paseo-daemon.js";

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

/** Stands in for the desktop app: offers this computer and answers what arrives. */
async function offerComputer(client: DaemonClient) {
  const owners: (boolean | undefined)[] = [];
  const registration = client.crossHostComputer.register({
    computerId: "laptop-1",
    label: "Laptop",
    asksForOthers: true,
  });
  registration.subscribe({
    snapshot: () => {},
    update: (message) => {
      if (message.type !== "cross.host.computer.execute") return;
      owners.push(message.payload.ownerAgent);
      void client.crossHostComputer.reply({
        subscriptionId: message.payload.subscriptionId,
        operationId: message.payload.operationId,
        result: { status: "ok", output: { content: "hi" } },
      });
    },
    error: () => {},
  });
  await registration.ready;
  return owners;
}

async function readAs(daemon: TestAmbleDaemon, agentId: string): Promise<void> {
  const url = new URL(`http://127.0.0.1:${daemon.port}/_internal/mcp/agents`);
  url.searchParams.set("callerAgentId", agentId);
  const mcp = await experimental_createMCPClient({
    transport: new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: daemon.mcpAuthorization(agentId) } },
    }),
  });
  try {
    const tools = await mcp.tools();
    await tools["work_computer_read_file"]!.execute!(
      { computer: "laptop-1", path: "/tmp/a" },
      { toolCallId: "read", messages: [] },
    );
  } finally {
    await mcp.close();
  }
}

test("a chat held by a device that is not an owner asks, also after a restart", async () => {
  const home = await tempDir("work-owner-home-");
  const cwd = await tempDir("work-owner-cwd-");
  const first = await start(home);
  const own = await first.client.createAgent({ ...getFullAccessConfig("codex"), cwd });
  const other = await first.client.createAgent({ ...getFullAccessConfig("codex"), cwd });
  // A device the host cannot verify as an Owner: a limited or removed pairing.
  await first.daemon.daemon.agentManager.adoptAgentOwner(other.id, "limited-device");
  const owners = await offerComputer(first.client);
  await readAs(first.daemon, own.id);
  await readAs(first.daemon, other.id);
  expect(owners).toEqual([true, false]);
  await first.stop();

  const second = await start(home);
  await second.client.refreshAgent(other.id);
  const after = await offerComputer(second.client);
  await readAs(second.daemon, other.id);
  expect(after).toEqual([false]);
}, 120_000);
