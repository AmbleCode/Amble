import { createServer } from "node:http";

export async function diagnosticFixture() {
  const methods: string[] = [];
  let mode: "ok" | "auth" | "transport" | "cycle" | "pages" | "large" | "echo" | "sse" = "ok";
  let beforeList: (() => Promise<void>) | undefined;
  const server = createServer(async (request, response) => {
    if (mode === "auth") {
      response.writeHead(401).end("DO-NOT-RETURN fixture-private");
      return;
    }
    if (mode === "transport") {
      response.writeHead(503).end("DO-NOT-RETURN fixture-private");
      return;
    }
    if (request.method !== "POST") {
      response.writeHead(405).end();
      return;
    }
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const message = JSON.parse(raw);
    methods.push(message.method);
    if (message.id === undefined) {
      response.writeHead(202).end();
      return;
    }
    if (mode === "sse") {
      response.writeHead(200, { "content-type": "text/event-stream" }).end("data: private");
      return;
    }
    let result: unknown;
    if (message.method === "initialize")
      result = {
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "fixture", version: "1" },
      };
    if (message.method === "tools/list") {
      await beforeList?.();
      const number = Number(message.params?.cursor ?? 0);
      let next: { nextCursor?: string } = {};
      if (mode === "cycle") next = { nextCursor: "0" };
      if (mode === "pages") next = { nextCursor: String(number + 1) };
      result = {
        tools: Array.from({ length: mode === "large" ? 140 : 1 }, (_, i) => ({
          name: mode === "echo" ? "fixture-private" : `validation_${number}_${i}`,
          inputSchema: { type: "object", properties: { count: { type: "number" } } },
        })),
        ...next,
      };
    }
    if (!response.destroyed)
      response
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  return {
    config: {
      type: "http" as const,
      url: `http://127.0.0.1:${address.port}/mcp`,
      headers: { Authorization: "fixture-private" },
    },
    methods,
    mode(value: typeof mode) {
      mode = value;
    },
    beforeList(value: () => Promise<void>) {
      beforeList = value;
    },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
