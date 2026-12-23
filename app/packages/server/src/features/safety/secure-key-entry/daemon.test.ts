// The whole path on a real daemon: agent tool call over MCP, card, answer over the websocket,
// dotenv write. Then everything the value could have leaked into is searched for it.
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Writable } from "node:stream";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AgentPermissionResponse } from "@getpaseo/protocol/agent-types";
import { DaemonClient } from "../../../server/test-utils/daemon-client.js";
import { createTestAgentClients } from "../../../server/test-utils/fake-agent-client.js";
import {
  createTestPaseoDaemon,
  type TestPaseoDaemon,
} from "../../../server/test-utils/paseo-daemon.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const CANARY = "sk-live-CANARY-7f3a9c1e5b2d";
const logs: string[] = [];
let daemon: TestPaseoDaemon;
let client: DaemonClient;
let mcp: Client;
let cwd: string;
let agentId: string;
const seen: unknown[] = [];

async function pendingCard() {
  for (let i = 0; i < 200; i += 1) {
    const found = [
      ...(daemon.daemon.agentManager.getAgent(agentId)?.pendingPermissions.values() ?? []),
    ].find((request) => request.name === "secure_key_entry");
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The key card never appeared");
}

async function waitUntilGone(id: string) {
  for (let i = 0; i < 200; i += 1) {
    if (!daemon.daemon.agentManager.getAgent(agentId)?.pendingPermissions.has(id)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The key card never closed");
}

function ask(args: Record<string, unknown> = {}) {
  return mcp.callTool({
    name: "request_keys",
    arguments: { names: ["SERVICE_API_KEY"], purpose: "To call the service", ...args },
  });
}

const submit = (value: string): AgentPermissionResponse => ({
  behavior: "allow",
  selectedActionId: "submit",
  updatedInput: { values: { SERVICE_API_KEY: value } },
});

async function filesContaining(root: string, needle: string): Promise<string[]> {
  const hits: string[] = [];
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const bytes = await readFile(file).catch(() => null);
    if (bytes?.includes(needle)) hits.push(file);
  }
  return hits;
}

beforeAll(async () => {
  cwd = await createTempDir("amble-secure-keys-", { cleanup: "manual" });
  const logger = pino(
    { level: "trace" },
    new Writable({
      write(chunk, _encoding, done) {
        logs.push(String(chunk));
        done();
      },
    }),
  );
  daemon = await createTestPaseoDaemon({
    agentClients: createTestAgentClients(),
    mcpEnabled: true,
    logger,
  });
  client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  await client.connect();
  client.subscribeRawMessages((message) => seen.push(message));
  await client.fetchAgents({ subscribe: {} });
  const agent = await client.createAgent({ provider: "codex", cwd });
  agentId = agent.id;
  mcp = new Client({ name: "secure-key-entry-test", version: "1.0.0" });
  await mcp.connect(
    new StreamableHTTPClientTransport(
      new URL(`http://127.0.0.1:${daemon.port}/_internal/mcp/agents?callerAgentId=${agentId}`),
      { requestInit: { headers: { Authorization: daemon.mcpAuthorization(agentId) } } },
    ),
  );
}, 90_000);

afterAll(async () => {
  await mcp?.close().catch(() => undefined);
  await client?.close().catch(() => undefined);
  await daemon?.close();
  if (cwd) await removeTempDir(cwd);
});

describe("request_keys on a running daemon", () => {
  test("the value reaches the dotenv file and nothing else", async () => {
    await writeFile(path.join(cwd, ".env"), "# keep me\nOTHER=1\n");
    const call = ask();
    const card = await pendingCard();

    // An answer that does not say a person gave it is refused and leaves the card up.
    const unattended = await client.respondToPermissionAndWait(agentId, card.id, submit(CANARY));
    expect(unattended.resolution.behavior).toBe("deny");
    expect(await readFile(path.join(cwd, ".env"), "utf8")).toBe("# keep me\nOTHER=1\n");

    const saved = await client.respondToPermissionAndWait(
      agentId,
      card.id,
      { ...submit(CANARY), message: CANARY },
      15_000,
      { answeredBy: "person" },
    );
    expect(saved.resolution).toEqual({ behavior: "allow", selectedActionId: "submit" });

    const result = await call;
    expect(result.structuredContent).toEqual({
      ok: true,
      status: "saved",
      path: ".env",
      names: ["SERVICE_API_KEY"],
    });
    expect(await readFile(path.join(cwd, ".env"), "utf8")).toBe(
      `# keep me\nOTHER=1\nSERVICE_API_KEY='${CANARY}'\n`,
    );

    // A duplicate after it settled is still swallowed: not forwarded, not echoed.
    await waitUntilGone(card.id);
    const late = await client.respondToPermissionAndWait(agentId, card.id, submit(CANARY), 15_000, {
      answeredBy: "person",
    });
    expect(late.resolution).toEqual({ behavior: "deny", selectedActionId: "dismiss" });

    // So is an answer to an id this process never issued (the daemon restarted under the card).
    const stale = await client.respondToPermissionAndWait(
      agentId,
      "secure-keys:from-before-a-restart",
      submit(CANARY),
      15_000,
      { answeredBy: "person" },
    );
    expect(stale.resolution).toEqual({ behavior: "deny", selectedActionId: "dismiss" });

    const timeline = await client.fetchAgentTimeline(agentId);
    await daemon.daemon.agentManager.flush();
    expect(JSON.stringify(result)).not.toContain(CANARY);
    expect(JSON.stringify(card)).not.toContain(CANARY);
    expect(JSON.stringify(timeline)).not.toContain(CANARY);
    expect(seen.length).toBeGreaterThan(0);
    expect(JSON.stringify(seen)).not.toContain(CANARY);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join("")).not.toContain(CANARY);
    expect(await filesContaining(daemon.paseoHome, CANARY)).toEqual([]);
    expect(await filesContaining(cwd, CANARY)).toEqual([path.join(cwd, ".env")]);
  }, 60_000);

  test("a value that cannot be written fails without quoting the value or the file", async () => {
    await writeFile(path.join(cwd, ".env"), "SERVICE_API_KEY=old-one\nSERVICE_API_KEY=old-two\n");
    const call = ask();
    const card = await pendingCard();
    const answer = await client.respondToPermissionAndWait(
      agentId,
      card.id,
      submit(CANARY),
      15_000,
      {
        answeredBy: "person",
      },
    );
    expect(answer.resolution.behavior).toBe("deny");
    const result = await call;
    expect(result.structuredContent).toEqual({
      ok: false,
      status: "failed",
      reason: "duplicate_names",
    });
    expect(JSON.stringify([result, answer])).not.toMatch(/CANARY|old-one|old-two/);
    expect(logs.join("")).not.toMatch(/CANARY|old-one|old-two/);
  }, 60_000);

  test("dismissing writes nothing", async () => {
    await waitUntilGone("none");
    await writeFile(path.join(cwd, ".env"), "OTHER=1\n");
    const call = ask();
    const card = await pendingCard();
    await client.respondToPermissionAndWait(
      agentId,
      card.id,
      { behavior: "deny", selectedActionId: "dismiss" },
      15_000,
      { answeredBy: "person" },
    );
    expect((await call).structuredContent).toEqual({ ok: false, status: "dismissed" });
    expect(await readFile(path.join(cwd, ".env"), "utf8")).toBe("OTHER=1\n");
  }, 60_000);

  test("a path outside the chat's folder never raises a card", async () => {
    const result = await ask({ path: "../.env" });
    expect(result.structuredContent).toEqual({
      ok: false,
      status: "failed",
      reason: "outside_workspace",
    });
  }, 30_000);
});
