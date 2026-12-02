import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { WebSocketServer } from "ws";
import { expect, it } from "vitest";
import { createLocalStudioTransport } from "./local-transport";
import { assertLocalStudioTarget } from "./local-transport/index";

it("opens only the selected IPC fixture and preserves binary/text without owner headers", async () => {
  const server = createServer();
  const wss = new WebSocketServer({ server });
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-studio-transport-test-${randomUUID()}`
      : join(tmpdir(), `amble-studio-${randomUUID()}.sock`);
  let authorization: unknown;
  wss.on("connection", (socket, request) => {
    authorization = request.headers.authorization;
    socket.on("message", (data, binary) => socket.send(data, { binary }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, resolve);
  });
  const transport = createLocalStudioTransport({
    kind: "local",
    home: "fixture-home",
    listen: `pipe://${socketPath}`,
    socketPath,
  });
  try {
    await new Promise<void>((resolve, reject) => {
      transport.onOpen(resolve);
      transport.onError(reject);
    });
    const text = new Promise<unknown>((resolve) => {
      const off = transport.onMessage((data, binary) => {
        off();
        expect(binary).toBe(false);
        resolve(data);
      });
    });
    transport.send("full foundation protocol text");
    expect(await text).toBe("full foundation protocol text");
    const bytes = new Promise<unknown>((resolve) => {
      const off = transport.onMessage((data, binary) => {
        off();
        expect(binary).toBe(true);
        resolve(data);
      });
    });
    transport.send(new Uint8Array([0, 255, 128]));
    expect(await bytes).toEqual(new Uint8Array([0, 255, 128]));
    expect(authorization).toBeUndefined();
  } finally {
    transport.close();
    for (const client of wss.clients) client.terminate();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 5000);

it("denies local target substitution/TCP before any networking", () => {
  expect(() =>
    createLocalStudioTransport({
      kind: "local",
      home: "fixture",
      listen: "pipe://first",
      socketPath: "second",
    }),
  ).toThrow("AMBLE_STUDIO_INVALID_TARGET");
  expect(() =>
    createLocalStudioTransport({
      kind: "local",
      home: "fixture",
      listen: "ws://127.0.0.1/ws",
      socketPath: "second",
    }),
  ).toThrow("AMBLE_STUDIO_INVALID_TARGET");
});
it("shared target assertion denies blank home/socket, missing IPC target, TCP and substitution", () => {
  const valid = { home: "explicit-home", listen: "pipe://fixture", socketPath: "fixture" };
  expect(() => assertLocalStudioTarget(valid)).not.toThrow();
  for (const change of [
    { home: "" },
    { home: " " },
    { listen: "pipe://" },
    { listen: "ws://127.0.0.1/ws" },
    { listen: "unix://other" },
    { socketPath: "" },
    { socketPath: "other" },
  ])
    expect(() => assertLocalStudioTarget({ ...valid, ...change })).toThrow(
      "AMBLE_STUDIO_INVALID_TARGET",
    );
});
