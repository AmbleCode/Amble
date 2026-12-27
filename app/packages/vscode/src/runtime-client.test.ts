import http, { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { WebSocketServer } from "ws";
import { beforeAll, expect, it, vi } from "vitest";
import { createRuntimeClient, createRuntimeTransport } from "./runtime-client";
import type { HostConnectionInput } from "./contracts";
import { createHostService } from "./host";

// The client's 15 s connect deadline also covers loading its message validator on the first
// connect in a process. A cold CI runner can spend most of that deadline there, so load it once
// here, with room, and let each test measure only its own handshake.
beforeAll(async () => {
  const f = await fixture();
  const client = createRuntimeClient({
    url: f.url,
    reconnect: { enabled: false },
    connectTimeoutMs: 120_000,
  });
  try {
    await client.connect();
  } finally {
    await client.close();
    await f.close();
  }
}, 150_000);

it("uses the public SDK over an admitted paired channel without TCP fallback or password auth", async () => {
  const f = await fixture();
  const createTransport = vi.fn(() => createRuntimeTransport({ url: f.url }));
  const client = createRuntimeClient(
    { url: "ws://localhost/ws", reconnect: { enabled: false } },
    { url: "ws://localhost/ws", admitted: { serverId: "fixture", createTransport } },
  );
  try {
    await client.connect();
    expect(createTransport).toHaveBeenCalledOnce();
    expect(f.frames[0].type).toBe("hello");
    expect(f.frames[0].auth).toBeUndefined();
  } finally {
    await client.close();
    await f.close();
  }
});

it("rejects a paired transport mixed with password authority before opening any channel", () => {
  const createTransport = vi.fn();
  expect(() =>
    createRuntimeClient(
      { url: "ws://localhost/ws" },
      {
        url: "ws://localhost/ws",
        password: "must-not-fallback",
        admitted: { serverId: "fixture", createTransport },
      },
    ),
  ).toThrow("INVALID_TARGET");
  expect(createTransport).not.toHaveBeenCalled();
});

// Fixture server speaks only the hello handshake. It cannot run a provider or access a host.
async function fixture(ipc = false) {
  const server = createServer();
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-vscode-test-${randomUUID()}`
      : join(tmpdir(), `amble-vscode-test-${randomUUID()}.sock`);
  const wss = new WebSocketServer({ server });
  const frames: Record<string, unknown>[] = [];
  wss.on("connection", (socket) =>
    socket.on("message", (data) => {
      const frame = JSON.parse(String(data));
      frames.push(frame);
      if (frame.type === "hello")
        socket.send(
          JSON.stringify({
            type: "session",
            message: {
              type: "status",
              payload: {
                status: "server_info",
                serverId: "fixture",
                hostname: null,
                version: null,
                features: {},
              },
            },
          }),
        );
    }),
  );
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    if (ipc) server.listen(socketPath, resolve);
    else server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const url = ipc
    ? "ws://localhost/ws"
    : `ws://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/ws`;
  return {
    url,
    socketPath,
    frames,
    async close() {
      for (const socket of wss.clients) socket.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

it("preserves IPC through an HTTP wrapper and sends no credential, without changing globals", async () => {
  const f = await fixture(true);
  const original = globalThis.WebSocket;
  const request = http.request;
  const wrappedRequest = vi.spyOn(http, "request").mockImplementation((...args) => {
    // VS Code bypasses its HTTP proxy/agent replacement only for IPC requests.
    const options = args[0] as http.RequestOptions;
    if (!options.socketPath) throw new Error("Fixture HTTP wrapper refused non-IPC routing");
    return Reflect.apply(request, http, args) as http.ClientRequest;
  });
  const input: HostConnectionInput = {
    url: f.url,
    local: {
      home: "fixture-home",
      socketPath: f.socketPath,
      listen: `${process.platform === "win32" ? "pipe" : "unix"}://${f.socketPath}`,
    },
  };
  const readTarget = vi.fn(async () => input.local!);
  const client = createRuntimeClient(
    { url: f.url, reconnect: { enabled: false } },
    input,
    readTarget,
  );
  try {
    await client.connect();
    expect(f.frames[0].type).toBe("hello");
    expect(f.frames[0].auth).toBeUndefined();
    expect(readTarget).toHaveBeenCalled();
    expect(globalThis.WebSocket).toBe(original);
  } finally {
    await client.close();
    wrappedRequest.mockRestore();
    await f.close();
  }
});

it("refuses a vanished owner endpoint before connecting or falling back to a password", async () => {
  const client = createRuntimeClient(
    { url: "ws://localhost/ws", password: "must-not-fallback", reconnect: { enabled: false } },
    {
      url: "ws://localhost/ws",
      local: { home: "fixture-home", socketPath: "unused", listen: "pipe://unused" },
    },
    async () => {
      throw new Error("AMBLE_LOCAL_OWNER_UNAVAILABLE");
    },
  );
  try {
    await expect(client.connect()).rejects.toThrow("AMBLE_LOCAL_OWNER_UNAVAILABLE");
  } finally {
    await client.close();
  }
});

it("supports a configured password containing spaces through Node WebSocket headers", async () => {
  const f = await fixture();
  const client = createRuntimeClient({
    url: f.url,
    password: "two words",
    reconnect: { enabled: false },
  });
  try {
    await client.connect();
    expect(f.frames[0]).toMatchObject({
      type: "hello",
      auth: { kind: "password", password: "two words" },
    });
  } finally {
    await client.close();
    await f.close();
  }
});

it("rejects substituted or empty local targets before reading the endpoint or opening a client", () => {
  const readTarget = vi.fn();
  for (const local of [
    { home: "fixture-home", listen: "pipe://first", socketPath: "second" },
    { home: "", listen: "pipe://first", socketPath: "first" },
    { home: "fixture-home", listen: "ws://127.0.0.1/ws", socketPath: "first" },
  ])
    expect(() =>
      createRuntimeClient(
        { url: "ws://localhost/ws" },
        { url: "ws://localhost/ws", local },
        readTarget,
      ),
    ).toThrow("AMBLE_STUDIO_INVALID_TARGET");
  expect(readTarget).not.toHaveBeenCalled();
});

it("preserves text and binary frames on the full Studio network transport", async () => {
  const server = createServer();
  const sockets = new WebSocketServer({ server });
  sockets.on("connection", (socket) => {
    socket.on("message", (data, binary) => socket.send(data, { binary }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const transport = createRuntimeTransport({
    url: `ws://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/ws`,
  });
  try {
    await new Promise<void>((resolve) => transport.onOpen(resolve));
    const received: Array<{ data: unknown; binary: boolean }> = [];
    const done = new Promise<void>((resolve) =>
      transport.onMessage((data, binary) => {
        received.push({ data, binary });
        if (received.length === 2) resolve();
      }),
    );
    transport.send("plain protocol frame");
    transport.send(Uint8Array.from([0, 255, 12]));
    await done;
    expect(received).toEqual([
      { data: "plain protocol frame", binary: false },
      { data: Uint8Array.from([0, 255, 12]), binary: true },
    ]);
  } finally {
    transport.close();
    for (const socket of sockets.clients) socket.terminate();
    await new Promise<void>((resolve) => sockets.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it.each([
  ["admitted:null", { admitted: null }],
  ["local:null", { local: null }],
  ["admitted:false", { admitted: false }],
  ["admitted:zero", { admitted: 0 }],
  ["admitted:string", { admitted: "invalid" }],
  ["admitted:empty-object", { admitted: {} }],
  ["local:false", { local: false }],
  ["local:zero", { local: 0 }],
  ["local:string", { local: "invalid" }],
  ["local:empty-object", { local: {} }],
  ["local:invalid-home", { local: { home: 1, listen: "pipe", socketPath: "pipe" } }],
  ["local:invalid-listen", { local: { home: "home", listen: 0, socketPath: "pipe" } }],
  ["local:invalid-socket", { local: { home: "home", listen: "pipe", socketPath: false } }],
])(
  "denies present malformed %s before password fallback or client creation",
  async (_name, authority) => {
    const createClient = vi.fn();
    const host = createHostService({ createClient });
    const input = {
      url: "ws://localhost/ws",
      password: "fixture-must-not-fallback",
      ...authority,
    } as unknown as HostConnectionInput;
    try {
      await expect(host.connect(input)).rejects.toMatchObject({
        code: "AMBLE_HOST_INVALID_CONNECTION",
      });
      expect(createClient).not.toHaveBeenCalled();
    } finally {
      await host.dispose();
    }
  },
);
