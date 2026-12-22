import { connect } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { WebSocket } from "ws";

import { readLocalCredential, readLocalCredentialForTarget } from "./local-credential.js";
import { resolvePidFilePath } from "./pid-lock.js";
import { writePrivateFileAtomic } from "./private-files.js";
import { DaemonClient } from "./test-utils/daemon-client.js";
import { ownerRequest } from "./test-utils/owner-request.js";
import { createTestPaseoDaemon, type TestPaseoDaemon } from "./test-utils/paseo-daemon.js";

// Built at run time so the secret scanner does not read a test value as a credential.
const FIRST_PASSWORD = ["first", "pipe", "password"].join("-");
const SECOND_PASSWORD = ["second", "pipe", "password"].join("-");

const MCP_INIT_BODY = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "owner-pipe-test", version: "1.0.0" },
  },
});

const cleanups: Array<() => Promise<unknown>> = [];

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!();
});

async function startDaemon(options: { mcpEnabled?: boolean } = {}): Promise<TestPaseoDaemon> {
  const daemon = await createTestPaseoDaemon({ relayEnabled: false, ...options });
  cleanups.push(() => daemon.close());
  return daemon;
}

/** Sends a hello over the owner pipe and reports whether the daemon admitted it. */
function helloOverPipe(endpoint: string, auth?: Record<string, string>): Promise<string> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket("ws://localhost/ws", { createConnection: () => connect(endpoint) });
    ws.once("error", reject);
    ws.once("close", (code, reason) => resolve(`${code} ${reason.toString()}`));
    ws.on("message", (data) => {
      const frame = JSON.parse(data.toString()) as { type: string };
      if (frame.type !== "session") return;
      resolve("admitted");
      ws.close();
    });
    ws.once("open", () => {
      ws.send(
        JSON.stringify({
          type: "hello",
          clientId: "owner-pipe-hello",
          clientType: "cli",
          protocolVersion: 1,
          ...(auth ? { auth } : {}),
        }),
      );
    });
  });
}

async function mcpStatusOverPipe(
  daemon: TestPaseoDaemon,
  query: string,
  token?: string | null,
): Promise<number> {
  const response = await fetch(`http://127.0.0.1:${daemon.port}/_internal/mcp/agents${query}`, {
    method: "POST",
    ...ownerRequest(daemon.ownerEndpoint!),
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: MCP_INIT_BODY,
  });
  await response.body?.cancel();
  return response.status;
}

describe("owner pipe requires a credential", () => {
  test("refuses HTTP without the local credential on a daemon with no password", async () => {
    const daemon = await startDaemon();
    const url = `http://127.0.0.1:${daemon.port}/api/status`;
    const endpoint = daemon.ownerEndpoint!;

    expect((await fetch(url, ownerRequest(endpoint))).status).toBe(401);
    expect((await fetch(url, ownerRequest(endpoint, "w".repeat(43)))).status).toBe(401);
    expect(
      (await fetch(url, ownerRequest(endpoint, readLocalCredential(daemon.paseoHome)))).status,
    ).toBe(200);
  });

  test("refuses a WebSocket hello without the local credential", async () => {
    const daemon = await startDaemon();
    const endpoint = daemon.ownerEndpoint!;

    await expect(helloOverPipe(endpoint)).resolves.toBe("4401 Password required");
    await expect(
      helloOverPipe(endpoint, { kind: "localCredential", token: "w".repeat(43) }),
    ).resolves.toBe("4401 Incorrect password");
    await expect(
      helloOverPipe(endpoint, { kind: "password", password: FIRST_PASSWORD }),
    ).resolves.toBe("4401 Incorrect password");
    await expect(
      helloOverPipe(endpoint, {
        kind: "localCredential",
        token: readLocalCredential(daemon.paseoHome)!,
      }),
    ).resolves.toBe("admitted");
  });

  test("refuses MCP without a credential and keeps an agent token to its own agent", async () => {
    const daemon = await startDaemon({ mcpEnabled: true });
    const cwd = await mkdtemp(join(tmpdir(), "owner-pipe-mcp-"));
    cleanups.push(() => rm(cwd, { recursive: true, force: true }));
    const create = () =>
      daemon.daemon.agentManager.createAgent({ provider: "claude", cwd }, undefined, {
        workspaceId: undefined,
      });
    const own = await create();
    const other = await create();
    const ownToken = daemon.daemon.agentManager.getAgentMcpToken(own.id);
    const localCredential = readLocalCredential(daemon.paseoHome);

    expect(await mcpStatusOverPipe(daemon, "")).toBe(401);
    expect(await mcpStatusOverPipe(daemon, `?callerAgentId=${own.id}`)).toBe(401);
    expect(await mcpStatusOverPipe(daemon, "", localCredential)).toBe(200);
    expect(await mcpStatusOverPipe(daemon, `?callerAgentId=${own.id}`, ownToken)).toBe(200);
    expect(await mcpStatusOverPipe(daemon, `?callerAgentId=${other.id}`, ownToken)).toBe(403);
  });

  test("changes or removes the password over the pipe only with the current one", async () => {
    const daemon = await startDaemon();
    const client = new DaemonClient({
      url: "ws://localhost/ws",
      clientId: "owner-pipe-password",
      socketPath: daemon.ownerEndpoint,
      localCredential: () => readLocalCredential(daemon.paseoHome) ?? undefined,
      reconnect: { enabled: false },
    });
    cleanups.push(() => client.close());
    await client.connect();
    expect(client.getLastServerInfoMessage()?.localCredentialAuth).toBe(false);

    await client.setDaemonPassword({ password: FIRST_PASSWORD });
    await expect(client.setDaemonPassword({ password: SECOND_PASSWORD })).rejects.toMatchObject({
      code: "current_password_required",
    });
    await expect(client.setDaemonPassword({ password: null })).rejects.toMatchObject({
      code: "current_password_required",
    });
    await expect(
      client.setDaemonPassword({ password: SECOND_PASSWORD, currentPassword: FIRST_PASSWORD }),
    ).resolves.toMatchObject({ passwordConfigured: true });
    await expect(
      client.setDaemonPassword({ password: null, currentPassword: SECOND_PASSWORD }),
    ).resolves.toMatchObject({ passwordConfigured: false });
  });

  test("reads the local credential for the owner pipe address", async () => {
    const home = await mkdtemp(join(tmpdir(), "owner-pipe-home-"));
    cleanups.push(() => rm(home, { recursive: true, force: true }));
    const token = "t".repeat(43);
    const ownerEndpoint = "\\\\.\\pipe\\paseo-owner-test";
    await writePrivateFileAtomic(join(home, "local-credential"), `${token}\n`);
    await writePrivateFileAtomic(
      resolvePidFilePath(home),
      JSON.stringify({ listen: "127.0.0.1:6767", ownerEndpoint }),
    );

    expect(readLocalCredentialForTarget(home, ownerEndpoint)).toBe(token);
    expect(readLocalCredentialForTarget(home, "\\\\.\\pipe\\someone-else")).toBeNull();
  });
});
