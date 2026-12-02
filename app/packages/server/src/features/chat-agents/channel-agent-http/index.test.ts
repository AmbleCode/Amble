import express from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it, vi } from "vitest";
import { createChannelAgentWebhookRoutes } from "./index.js";
const servers: ReturnType<typeof createServer>[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});
async function start(handler: (id: string, request: Request) => Promise<Response>, timeout = 1000) {
  const app = express();
  app.use(
    "/api/channel-agent",
    createChannelAgentWebhookRoutes(() => ({ handleWebhook: handler }), timeout),
  );
  // A daemon JSON parser must not consume provider activity before its own authentication.
  app.use(express.json());
  const server = createServer(app);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/channel-agent/bot-1`;
}
it("preserves raw signed bytes and authorization while discarding upstream cookies", async () => {
  const handler = vi.fn(async (_id: string, request: Request) => {
    expect(await request.text()).toBe("{  raw body }");
    expect(request.headers.get("authorization")).toBe("Bearer synthetic");
    return new Response("{}", { status: 202, headers: { "set-cookie": "secret" } });
  });
  const response = await fetch(await start(handler), {
    method: "POST",
    body: "{  raw body }",
    headers: { authorization: "Bearer synthetic", "content-type": "application/json" },
  });
  expect(response.status).toBe(202);
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(handler).toHaveBeenCalledOnce();
});
it("denies oversized and encoded ingress before dispatch", async () => {
  const handler = vi.fn(async () => new Response(null, { status: 202 }));
  const url = await start(handler);
  expect((await fetch(url, { method: "POST", body: "x".repeat(65_537) })).status).toBe(413);
  expect(
    (await fetch(url, { method: "POST", body: "x", headers: { "content-encoding": "gzip" } }))
      .status,
  ).toBe(415);
  expect(handler).not.toHaveBeenCalled();
});
it("bounds stalled handlers and stalled or oversized provider response streams", async () => {
  const stalled = await start(() => new Promise(() => undefined), 25);
  expect((await fetch(stalled, { method: "POST", body: "{}" })).status).toBe(408);
  const stream = await start(
    async () =>
      new Response(new ReadableStream({ start() {}, cancel: () => new Promise(() => undefined) })),
    25,
  );
  expect((await fetch(stream, { method: "POST", body: "{}" })).status).toBe(408);
  const oversized = await start(async () => new Response("x".repeat(65_537)));
  expect((await fetch(oversized, { method: "POST", body: "{}" })).status).toBe(400);
});
it("forwards only the Meta handshake query on GET and returns plain text", async () => {
  const handler = vi.fn(async (_id: string, request: Request) => {
    const url = new URL(request.url);
    expect([...url.searchParams.keys()].sort()).toEqual(["hub.challenge", "hub.mode"]);
    return new Response(url.searchParams.get("hub.challenge"), {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
  });
  const base = await start(handler);
  const response = await fetch(`${base}?hub.mode=subscribe&hub.challenge=abc&token=leak`);
  expect([response.status, await response.text()]).toEqual([200, "abc"]);
  expect(response.headers.get("content-type")).toContain("text/plain");
});
it("passes the Meta signature header and nothing else through", async () => {
  const handler = vi.fn(async (_id: string, request: Request) => {
    expect(request.headers.get("x-hub-signature-256")).toBe("sha256=abc");
    expect(request.headers.get("cookie")).toBeNull();
    return new Response(null, { status: 200 });
  });
  const response = await fetch(await start(handler), {
    method: "POST",
    body: "{}",
    headers: { "x-hub-signature-256": "sha256=abc", cookie: "a=b" },
  });
  expect(response.status).toBe(200);
});
