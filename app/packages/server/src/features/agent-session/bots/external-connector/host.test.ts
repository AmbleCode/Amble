// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// The Connector behind a user's own HTTPS tunnel: requests arrive with the saved public hostname
// in `Host`, which the daemon's DNS-rebinding allowlist does not know unless the routes say so.
import { request } from "node:http";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { DaemonClient } from "../../../../server/test-utils/daemon-client.js";
import {
  createTestPaseoDaemon,
  type TestAmbleDaemon,
} from "../../../../server/test-utils/paseo-daemon.js";

const PUBLIC_HOST = "amble-connector.invalid";
const CONNECTOR = "/api/external-bots/connector";

const CONNECTOR_ROUTES: Array<[method: string, path: string]> = [
  ["POST", CONNECTOR],
  ["GET", `${CONNECTOR}/.well-known/oauth-protected-resource`],
  ["GET", `${CONNECTOR}/.well-known/oauth-authorization-server`],
  ["GET", "/api/external-bots/.well-known/oauth-authorization-server"],
  ["GET", "/api/external-bots/oauth/authorization-server"],
  ["POST", "/api/external-bots/oauth/register"],
  ["GET", "/api/external-bots/oauth/authorize"],
  ["POST", "/api/external-bots/oauth/consent"],
  ["POST", "/api/external-bots/oauth/token"],
  ["POST", "/api/external-bots/oauth/revoke"],
  ["GET", "/.well-known/oauth-protected-resource/api/external-bots/connector"],
  ["GET", "/.well-known/oauth-authorization-server/api/external-bots"],
];

const OTHER_ROUTES: Array<[method: string, path: string]> = [
  ["GET", "/"],
  ["GET", "/api/health"],
  ["GET", "/api/status"],
  ["GET", "/ws"],
  ["POST", "/mcp"],
  ["POST", "/_internal/mcp/agents"],
  ["GET", "/api/external-bots"],
  ["GET", "/api/external-bots/anything"],
  ["POST", `${CONNECTOR}/`],
  ["POST", `${CONNECTOR}/extra`],
  ["POST", `${CONNECTOR}/../../status`],
];

let daemon: TestAmbleDaemon;
let client: DaemonClient;
let token: string;

function send(host: string, method: string, path: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const outgoing = request(
      { host: "127.0.0.1", port: daemon.port, method, path, headers: { ...headers, host } },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (body += chunk));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      },
    );
    outgoing.on("error", reject);
    outgoing.end(
      method === "POST"
        ? JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
        : undefined,
    );
  });
}

const rejectedHost = { status: 403, body: JSON.stringify({ error: "Invalid Host header" }) };

async function configure(enabled: boolean, publicBaseUrl?: string) {
  await client.requestExternalBots({
    action: "configure",
    enabled,
    ...(publicBaseUrl ? { publicBaseUrl } : {}),
  });
}

describe("Connector requests under the saved public hostname", () => {
  beforeAll(async () => {
    daemon = await createTestPaseoDaemon({ hostnames: [] });
    client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
    await client.connect();
    await configure(true, `https://${PUBLIC_HOST}`);
    const created = await client.requestExternalBots({
      action: "create_bot",
      name: "Tunnel",
      vendor: "other",
    });
    token = (created.result as { token: string }).token;
  }, 300_000);

  afterAll(async () => {
    await client?.close();
    await daemon?.close();
  });

  test("reaches every Connector route and still requires the Bot token", async () => {
    await configure(true, `https://${PUBLIC_HOST}`);
    for (const [method, path] of CONNECTOR_ROUTES) {
      const response = await send(PUBLIC_HOST, method, path);
      expect(response, `${method} ${path}`).not.toEqual(rejectedHost);
    }
    expect((await send(PUBLIC_HOST, "POST", CONNECTOR)).status).toBe(401);
    const wrong = await send(PUBLIC_HOST, "POST", CONNECTOR, {
      authorization: "Bearer amble_eb_wrong",
    });
    expect(wrong.status).toBe(401);
    const authorized = await send(`${PUBLIC_HOST.toUpperCase()}:443`, "POST", `${CONNECTOR}?a=1`, {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    });
    expect(authorized.status).toBe(200);
    expect(authorized.body).toContain("check_in");
  });

  test("refuses every other route under that hostname", async () => {
    await configure(true, `https://${PUBLIC_HOST}`);
    for (const [method, path] of OTHER_ROUTES) {
      expect(await send(PUBLIC_HOST, method, path), `${method} ${path}`).toEqual(rejectedHost);
    }
  });

  test("refuses other hostnames on the Connector routes", async () => {
    await configure(true, `https://${PUBLIC_HOST}`);
    for (const host of ["evil.invalid", `sub.${PUBLIC_HOST}`, `${PUBLIC_HOST}.evil.invalid`]) {
      expect(await send(host, "POST", CONNECTOR), host).toEqual(rejectedHost);
    }
  });

  test("refuses the saved hostname while the connector is off", async () => {
    await configure(false, `https://${PUBLIC_HOST}`);
    for (const [method, path] of CONNECTOR_ROUTES) {
      expect(await send(PUBLIC_HOST, method, path), `${method} ${path}`).toEqual(rejectedHost);
    }
  });

  test("follows a changed address at once", async () => {
    await configure(true, "https://second.invalid");
    expect(await send(PUBLIC_HOST, "POST", CONNECTOR)).toEqual(rejectedHost);
    expect((await send("second.invalid", "POST", CONNECTOR)).status).toBe(401);
  });
});
