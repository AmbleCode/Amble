import http from "node:http";
import { Readable } from "node:stream";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

// This subprocess has one fixed endpoint and only its caller's derived capability.
// It opens no listener and never receives the daemon's root secret or owner proof.
const socketPath = process.env.AMBLE_AGENT_MCP_SOCKET;
const agentId = process.env.AMBLE_AGENT_MCP_AGENT_ID;
const capability = process.env.AMBLE_AGENT_MCP_CAPABILITY;
delete process.env.AMBLE_AGENT_MCP_CAPABILITY;

if (!socketPath || !agentId || !capability) {
  process.stderr.write(
    "AGENT_MCP_TRANSPORT_UNAVAILABLE: Missing private transport configuration.\n",
  );
  process.exitCode = 1;
} else {
  const endpoint = new URL("http://localhost/_internal/mcp/agents");
  endpoint.searchParams.set("callerAgentId", agentId);
  const requests = new Set();
  const stdio = new StdioServerTransport();
  const remote = new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization: `Bearer ${capability}` } },
    fetch: (url, init = {}) =>
      new Promise((resolve, reject) => {
        // The URL is an HTTP routing label, never a TCP destination. Do not follow
        // redirects or send this capability to a different route or caller.
        if (
          new URL(url).href !== endpoint.href ||
          (init.body !== undefined && typeof init.body !== "string")
        ) {
          reject(new Error("AGENT_MCP_TRANSPORT_UNAVAILABLE"));
          return;
        }
        const request = http.request(
          {
            socketPath,
            path: endpoint.pathname + endpoint.search,
            method: init.method ?? "GET",
            headers: Object.fromEntries(new Headers(init.headers)),
            signal: init.signal ?? undefined,
            agent: false,
          },
          (response) => {
            const headers = new Headers();
            for (let index = 0; index < response.rawHeaders.length; index += 2) {
              headers.append(response.rawHeaders[index], response.rawHeaders[index + 1]);
            }
            const status = response.statusCode ?? 500;
            const empty = [204, 205, 304].includes(status);
            if (empty) response.resume();
            resolve(new Response(empty ? null : Readable.toWeb(response), { status, headers }));
          },
        );
        requests.add(request);
        request.once("close", () => requests.delete(request));
        request.once("error", reject);
        request.end(init.body);
      }),
  });
  let closing;
  const close = () =>
    (closing ??= (async () => {
      for (const request of requests) request.destroy();
      await Promise.allSettled([remote.close(), stdio.close()]);
    })());
  const fail = () => {
    if (closing) return;
    // Do not print raw SDK/HTTP errors: they may contain credentials or bodies.
    process.stderr.write("AGENT_MCP_TRANSPORT_UNAVAILABLE: Private MCP connection failed.\n");
    process.exitCode = 1;
    void close();
  };
  // SDK transports expose callback properties, rather than DOM EventTarget APIs.
  Object.assign(remote, {
    onerror: fail,
    onmessage: (message) => {
      if ("result" in message && typeof message.result?.protocolVersion === "string") {
        remote.setProtocolVersion(message.result.protocolVersion);
      }
      void stdio.send(message).catch(fail);
    },
  });
  Object.assign(stdio, {
    onerror: fail,
    onmessage: (message) => {
      // This runner speaks the initialize-based protocol. A newer client probes with
      // server/discover first; forwarded, the host rejects it for lack of that era's
      // HTTP headers and the runner would exit. Decline it so the client initializes.
      const reply =
        message.method === "server/discover" && "id" in message
          ? stdio.send({
              jsonrpc: "2.0",
              id: message.id,
              error: { code: -32601, message: "Method not found" },
            })
          : remote.send(message);
      void reply.catch(fail);
    },
  });
  process.stdin.once("end", close);
  process.stdin.once("close", close);
  process.stdout.once("error", fail);
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
  try {
    await remote.start();
    await stdio.start();
  } catch {
    fail();
  }
}
