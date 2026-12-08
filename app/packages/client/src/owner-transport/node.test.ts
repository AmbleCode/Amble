import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocketServer, type WebSocket } from "ws";
import {
  createDaemonChannel,
  exportPublicKey,
  generateKeyPair,
  openDaemonSecureChannel,
  type Transport,
} from "@getpaseo/relay/e2ee";
import { openPinnedEncryptedChannel } from "./node.js";

// ADR-0123: the owner client uses the default secure handshake and retries once with endpoint
// protocol v2 when a previous-release host answers E2EE_UPDATE_REQUIRED. Both attempts pin the key.
const servers: WebSocketServer[] = [];
afterEach(() => {
  vi.useRealTimers();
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

async function host(kind: "legacy-only" | "updated" | "protected" | "v2-only" | "v2-behind-relay") {
  const key = generateKeyPair();
  const connections: number[] = [];
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  servers.push(server);
  await new Promise((resolve) => server.once("listening", resolve));
  server.on("connection", (socket) => {
    connections.push(Date.now());
    if (kind === "v2-only" || kind === "v2-behind-relay") {
      // A previous-release Amble host: anything but an endpoint protocol v2 hello needs an update.
      socket.once("message", (data) => {
        let version: unknown;
        try {
          version = (JSON.parse(data.toString()) as { version?: unknown }).version;
        } catch {
          version = undefined;
        }
        if (version === 2) return;
        if (kind === "v2-only") {
          socket.close(4004, "E2EE_UPDATE_REQUIRED");
          return;
        }
        // The hosted relay replaces the host's close, so only the reply itself arrives.
        socket.send(JSON.stringify({ type: "e2ee_error", code: "E2EE_UPDATE_REQUIRED" }), () =>
          socket.close(1012, "Server disconnected"),
        );
      });
    }
    const transport = wire(socket);
    // Echo every decrypted message back through the secured channel.
    let send: ((data: string | ArrayBuffer) => Promise<void>) | undefined;
    const events = { onmessage: (data: string | ArrayBuffer) => void send?.(data) };
    const opening =
      kind === "legacy-only"
        ? createDaemonChannel(transport, key, events)
        : openDaemonSecureChannel(transport, {
            daemonKeyPair: key,
            events,
            ...(kind === "protected" ? { minimumMode: "protected" as const } : {}),
          });
    opening.then(
      (channel) => {
        send = (data) => channel.send(data);
        return undefined;
      },
      // The hosted relay reports every host refusal to the client as 1012.
      () => socket.close(1012, "Server disconnected"),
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
  it.each(["updated", "protected", "legacy-only"] as const)(
    "connects to a host (%s) on the first attempt",
    async (kind) => {
      const { url, pinned, connections } = await host(kind);
      expect(await echoOnce(url, pinned)).toBe("ping");
      expect(connections).toHaveLength(1);
    },
  );

  it.each(["v2-only", "v2-behind-relay"] as const)(
    "retries once with endpoint protocol v2 for a previous-release host (%s)",
    async (kind) => {
      // A date at which the retired protocol is still admitted.
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-01T00:00:00Z"));
      const { url, pinned, connections } = await host(kind);
      expect(await echoOnce(url, pinned)).toBe("ping");
      expect(connections).toHaveLength(2);
    },
  );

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
