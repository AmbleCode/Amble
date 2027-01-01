import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  assertPublicHttpsUrl,
  guardedFetch,
  needsOwnerApproval,
  type Resolver,
} from "./network.js";
import { McpOauthService } from "./service.js";
import { McpOauthStore } from "./store.js";

const resolvesTo =
  (address: string): Resolver =>
  (_host, callback) =>
    callback(null, [{ address, family: address.includes(":") ? 6 : 4 }]);

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

describe("owner-approved private server addresses", () => {
  test("which typed addresses ask first", async () => {
    for (const url of [
      "http://localhost:3000/mcp",
      "https://192.168.1.4/mcp",
      "https://[::1]/mcp",
      "https://nas.local/mcp",
      "http://203.0.113.7/mcp",
    ])
      expect(await needsOwnerApproval(url), url).toBe(true);
    expect(await needsOwnerApproval("https://home.example.com", resolvesTo("10.0.0.5"))).toBe(true);
    expect(await needsOwnerApproval("https://mcp.example.com", resolvesTo("93.184.216.34"))).toBe(
      false,
    );
    // No approval covers these; they stay refused.
    for (const url of [
      "http://169.254.169.254/latest",
      "https://[fd00:ec2::254]/",
      "http://0.0.0.0/",
      "file:///etc/passwd",
    ])
      expect(await needsOwnerApproval(url), url).toBe(false);
  });

  test("approval covers the typed origin only", () => {
    const owner = "http://192.168.1.4:3000";
    expect(assertPublicHttpsUrl("http://192.168.1.4:3000/token", owner).pathname).toBe("/token");
    for (const url of [
      "http://192.168.1.4:9000/token",
      "http://192.168.1.5:3000/token",
      "http://localhost/token",
      "https://10.0.0.1/token",
      "http://auth.example.com/token",
    ])
      expect(() => assertPublicHttpsUrl(url, owner), url).toThrow("MCP_OAUTH_URL_REFUSED");
    expect(() => assertPublicHttpsUrl("http://169.254.169.254/", "http://169.254.169.254")).toThrow(
      "MCP_OAUTH_URL_REFUSED",
    );
  });

  test("a redirect from the approved server to another inward address is refused", async () => {
    const server = createServer((request, response) => {
      if (request.url === "/ok") return void response.end("fine");
      response.writeHead(302, { location: "http://127.0.0.1:1/elsewhere" });
      response.end();
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    cleanups.push(() => server.close());
    const address = server.address();
    if (!address || typeof address !== "object") throw new Error("no port");
    const ownerOrigin = `http://127.0.0.1:${address.port}`;

    await expect(guardedFetch(`${ownerOrigin}/ok`)).rejects.toThrow("MCP_OAUTH_URL_REFUSED");
    expect((await guardedFetch(`${ownerOrigin}/ok`, { ownerOrigin })).body).toBe("fine");
    await expect(guardedFetch(`${ownerOrigin}/move`, { ownerOrigin })).rejects.toThrow(
      "MCP_OAUTH_URL_REFUSED",
    );
  });

  test("a sign-in asks first, then runs only after approval", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "amble-mcp-private-"));
    const seen: (string | undefined)[] = [];
    const service = new McpOauthService({
      store: new McpOauthStore(path.join(dir, "tokens.json")),
      openUrl: async () => {},
      fetch: async (_url, options) => {
        seen.push(options?.ownerOrigin);
        return { status: 404, headers: {}, body: "" };
      },
    });
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const input = { name: "nas", serverUrl: "http://192.168.1.4:3000/mcp" };

    expect(await service.start(input)).toEqual({
      state: "failed",
      code: "MCP_OAUTH_PRIVATE_ADDRESS",
    });
    expect(seen).toEqual([]);

    await service.start({ ...input, allowPrivateAddress: true });
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(["http://192.168.1.4:3000"]));
  });
});
