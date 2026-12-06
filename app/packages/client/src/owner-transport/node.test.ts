import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer, type WebSocket } from "ws";
import {
  createDaemonChannel,
  exportPublicKey,
  generateKeyPair,
  openDaemonSecureChannel,
  type Transport,
} from "@getpaseo/relay/e2ee";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  createFileProtocolHintStore,
  createMemoryProtocolHintStore,
  openPinnedEncryptedChannel,
  type ProtocolHintStore,
} from "./node.js";

// ADR-0123: the owner client offers Amble endpoint protocol v2 first and retries once with the
// default handshake when a host that only speaks the earlier secure channel answers
// E2EE_UPDATE_REQUIRED. Both attempts pin the host key.
const servers: WebSocketServer[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    for (const client of server.clients) client.terminate();
    server.close();
  }
});

function wire(socket: WebSocket): Transport {
  const transport: Transport = {
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (data) =>
      new Promise<void>((resolve, reject) =>
        socket.send(data, (error) => {
          if (error) reject(error);
          else resolve();
        }),
      ),
    close: (code, reason) => socket.close(code, reason),
  };
  socket.on("message", (data, binary) => {
    void transport.onmessage?.({
      data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
      isBinary: binary,
    });
  });
  socket.on("close", (code) => transport.onclose?.(code, ""));
  return transport;
}

async function host(kind: "legacy-only" | "updated" | "v2-only") {
  const key = generateKeyPair();
  const connections: number[] = [];
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  servers.push(server);
  await new Promise((resolve) => server.once("listening", resolve));
  server.on("connection", (socket) => {
    connections.push(Date.now());
    if (kind === "v2-only") {
      // A previous-release Amble host: anything but an endpoint protocol v2 hello needs an update.
      socket.once("message", (data) => {
        let version: unknown;
        try {
          version = (JSON.parse(data.toString()) as { version?: unknown }).version;
        } catch {
          version = undefined;
        }
        if (version !== 2) socket.close(4004, "E2EE_UPDATE_REQUIRED");
      });
    }
    const transport = wire(socket);
    // Echo every decrypted message back through the secured channel.
    let send: ((data: string | ArrayBuffer) => Promise<void>) | undefined;
    const events = { onmessage: (data: string | ArrayBuffer) => void send?.(data) };
    const opening =
      kind === "legacy-only"
        ? createDaemonChannel(transport, key, events)
        : openDaemonSecureChannel(transport, { daemonKeyPair: key, events });
    opening.then(
      (channel) => {
        send = (data) => channel.send(data);
        return undefined;
      },
      () => socket.terminate(),
    );
  });
  const port = (server.address() as { port: number }).port;
  return {
    url: `ws://127.0.0.1:${port}`,
    pinned: exportPublicKey(key.publicKey),
    connections,
  };
}

async function echoOnce(url: string, pinned: string) {
  const channel = await openPinnedEncryptedChannel(
    { serverId: "host", daemonPublicKeyB64: pinned },
    url,
  );
  try {
    const reply = new Promise<string | ArrayBuffer>((resolve) => {
      const stop = channel.message((data) => {
        stop();
        resolve(data);
      });
    });
    await channel.send("ping");
    return await reply;
  } finally {
    channel.close();
  }
}

describe("openPinnedEncryptedChannel protocol negotiation", () => {
  it("connects to an updated host on the first attempt with endpoint protocol v2", async () => {
    const { url, pinned, connections } = await host("updated");
    expect(await echoOnce(url, pinned)).toBe("ping");
    expect(connections).toHaveLength(1);
  });

  it("retries once on a fresh socket when a legacy-only host answers E2EE_UPDATE_REQUIRED", async () => {
    const { url, pinned, connections } = await host("legacy-only");
    expect(await echoOnce(url, pinned)).toBe("ping");
    expect(connections).toHaveLength(2);
  });

  it("does not accept a host that fails the pinned key on either attempt", async () => {
    const { url, connections } = await host("legacy-only");
    const wrong = exportPublicKey(generateKeyPair().publicKey);
    await expect(
      Promise.race([
        echoOnce(url, wrong),
        new Promise((_, reject) => setTimeout(() => reject(new Error("TIMED_OUT")), 3000)),
      ]),
    ).rejects.toThrow();
    expect(connections.length).toBeLessThanOrEqual(2);
  }, 10_000);
});

describe("stored per-host protocol hint (ADR-0123)", () => {
  const open = (url: string, pinned: string, protocolHints: ProtocolHintStore) =>
    openPinnedEncryptedChannel({ serverId: "host", daemonPublicKeyB64: pinned }, url, undefined, {
      protocolHints,
    });

  async function ping(channel: Awaited<ReturnType<typeof open>>) {
    try {
      const reply = new Promise<string | ArrayBuffer>((resolve) => {
        const stop = channel.message((data) => {
          stop();
          resolve(data);
        });
      });
      await channel.send("ping");
      return await reply;
    } finally {
      channel.close();
    }
  }

  it("skips the v2 attempt on the next connection to a host that needed the retry", async () => {
    const { url, pinned, connections } = await host("legacy-only");
    const hints = createMemoryProtocolHintStore();
    expect(await ping(await open(url, pinned, hints))).toBe("ping");
    expect(connections).toHaveLength(2);
    expect(await ping(await open(url, pinned, hints))).toBe("ping");
    expect(connections).toHaveLength(3);
  });

  it("records no hint when an updated host accepts v2", async () => {
    const hints = createMemoryProtocolHintStore();
    const updated = await host("updated");
    expect(await ping(await open(updated.url, updated.pinned, hints))).toBe("ping");
    expect(hints.get(`host:${updated.pinned}`)).toBeUndefined();
  });

  it("falls back to v2 and drops the hint when the hinted handshake is refused", async () => {
    const { url, pinned, connections } = await host("v2-only");
    const hints = createMemoryProtocolHintStore();
    hints.set(`host:${pinned}`, { protocol: "paseo", recordedAt: Date.now() });
    expect(await ping(await open(url, pinned, hints))).toBe("ping");
    expect(connections).toHaveLength(2);
    expect(hints.get(`host:${pinned}`)).toBeUndefined();
  });

  it("ignores a stale hint and reads a corrupt hint file as no hint", async () => {
    const { url, pinned, connections } = await host("legacy-only");
    const hints = createMemoryProtocolHintStore();
    hints.set(`host:${pinned}`, { protocol: "paseo", recordedAt: Date.now() - 2 * 86_400_000 });
    expect(await ping(await open(url, pinned, hints))).toBe("ping");
    expect(connections).toHaveLength(2);

    const directory = mkdtempSync(path.join(tmpdir(), "protocol-hints-"));
    try {
      const file = path.join(directory, "hints.json");
      writeFileSync(file, "{not json");
      const store = createFileProtocolHintStore(file);
      expect(store.get(`host:${pinned}`)).toBeUndefined();
      store.set(`host:${pinned}`, { protocol: "paseo", recordedAt: 5 });
      expect(createFileProtocolHintStore(file).get(`host:${pinned}`)).toEqual({
        protocol: "paseo",
        recordedAt: 5,
      });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
