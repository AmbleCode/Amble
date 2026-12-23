import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { afterEach, expect, test } from "vitest";
import { PairingSnapshot, enrollTest } from "../features/pairing/client-identity/testing.js";
import { RemoteAccess } from "../features/remote-routes/remote-access/access.js";
import {
  openRelayChannel,
  startRelay,
} from "../features/remote-routes/remote-access/relay-testing.js";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import { loadOrCreateDaemonKeyPair } from "./daemon-keypair.js";
import { createTestPaseoDaemon } from "./test-utils/index.js";

// Extension tools and native build status, asked for over the daemon's own agent tool route. The
// pairing, the session, the chat and the access resolution are all the running host's.

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

test("a chat started from a paired computer can use extension tools and build status", async () => {
  const relay = await startRelay(cleanups);
  const project = mkdtempSync(path.join(tmpdir(), "amble-addon-tools-"));
  cleanups.push(() => rm(project, { recursive: true, force: true, maxRetries: 5 }));
  const daemon = await createTestPaseoDaemon({
    relayEnabled: true,
    relayEndpoint: `127.0.0.1:${relay.port}`,
    relayUseTls: false,
  });
  cleanups.push(() => daemon.close());
  await relay.ready;

  const snapshot = new PairingSnapshot(daemon.paseoHome);
  cleanups.push(() => snapshot.close());
  const access = new RemoteAccess(snapshot, () => undefined);
  const paired = enrollTest(
    access,
    access.approve({ label: "Laptop", permissions: [...OWNER_PERMISSIONS] }).code,
  );
  const channel = await openRelayChannel(cleanups, {
    relayPort: relay.port,
    serverId: daemon.daemon.getServerId(),
    daemonPublicKeyB64: (await loadOrCreateDaemonKeyPair(daemon.paseoHome)).publicKeyB64,
  });
  await channel.channel.send(
    JSON.stringify({ type: "lyre.owner.admit", credential: paired.credential }),
  );
  expect(await channel.nextText(0)).toMatchObject({ type: "lyre.owner.ready" });
  const client = new DaemonClient({
    url: "ws://relay.invalid/ws",
    clientId: "paired-laptop",
    reconnect: { enabled: false },
    transportFactory: () => channel.transport(),
  });
  cleanups.push(() => client.close());
  await client.connect();

  const opened = await client.openProject(project);
  const workspaceId = opened.workspace!.id;
  const agent = await client.createAgent({
    provider: "claude",
    cwd: project,
    workspaceId,
    modeId: "default",
    title: "Uses add-ons",
  });

  const mcp = new Client({ name: "addon-tools-access", version: "1" });
  await mcp.connect(
    new StreamableHTTPClientTransport(
      new URL(`http://127.0.0.1:${daemon.port}/_internal/mcp/agents?callerAgentId=${agent.id}`),
      { requestInit: { headers: { Authorization: daemon.mcpAuthorization(agent.id) } } },
    ),
  );
  cleanups.push(() => mcp.close());

  const build = await mcp.callTool({ name: "read_native_build_status", arguments: {} });
  expect(build.structuredContent).toEqual({ workspaceId, states: [] });
  const extensions = await mcp.callTool({ name: "list_extensions", arguments: {} });
  expect(extensions.structuredContent).toMatchObject({ extensions: [] });

  // The fence stays live: once the pairing is revoked the same chat is refused.
  access.revoke(paired.principalId);
  const refused = await mcp.callTool({ name: "read_native_build_status", arguments: {} });
  expect(refused.isError).toBe(true);
  expect(refused.structuredContent).toEqual({ code: "NATIVE_TARGET_DENIED" });
});
