// A minimal ACP agent for the Publish setup assistant test. It calls the real Amble tool with the
// address and token the daemon hands it, so the approval card comes from the real host path.
const readline = require("node:readline");

let mcp = null;
const send = (message) =>
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

async function changeBundleId() {
  const response = await fetch(mcp.url, {
    method: "POST",
    headers: {
      ...Object.fromEntries((mcp.headers ?? []).map((header) => [header.name, header.value])),
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "change_publish_setup",
        arguments: {
          change: { kind: "app-identity", platform: "ios", identifier: "com.example.demo" },
          reason: "You asked for com.example.demo as the iOS bundle identifier.",
        },
      },
    }),
  });
  const body = await response.text();
  const data = body.split(/\r?\n/).find((line) => line.startsWith("data:"));
  const reply = JSON.parse(data ? data.slice(5) : body);
  return reply.result?.structuredContent ?? reply.result ?? reply.error ?? reply;
}

readline.createInterface({ input: process.stdin }).on("line", async (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined || !method) return;
  let result = {};
  if (method === "initialize")
    result = {
      protocolVersion: 1,
      agentCapabilities: { mcpCapabilities: { http: true } },
      authMethods: [],
    };
  if (method === "session/new") {
    mcp =
      params.mcpServers.find((server) => String(server.url).includes("/_internal/mcp/agents")) ??
      null;
    result = {
      sessionId: "publish-setup",
      modes: { currentModeId: "default", availableModes: [{ id: "default", name: "Default" }] },
    };
  }
  if (method === "session/prompt") {
    if (JSON.stringify(params.prompt).includes("com.example.demo")) {
      let text;
      try {
        text = `Setup tool result: ${JSON.stringify(await changeBundleId())}`;
      } catch (error) {
        text = `Setup tool failed: ${error.message}`;
      }
      send({
        method: "session/update",
        params: {
          sessionId: params.sessionId,
          update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
        },
      });
    }
    result = { stopReason: "end_turn" };
  }
  send({ id, result });
});
