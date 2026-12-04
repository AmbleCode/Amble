import { EventEmitter } from "node:events";
import { describe, expect, test, vi } from "vitest";

vi.mock("electron", () => ({
  BrowserWindow: { getAllWindows: () => [] },
  ipcMain: { handle: vi.fn() },
  session: { fromPartition: vi.fn() },
}));
vi.mock("electron-log/main", () => ({ default: { info: vi.fn(), warn: vi.fn() } }));

import { createBrowserProxyManager } from "../../browser-proxy/index.js";
import type { TransportWebSocket } from "../../../daemon/local-transport.js";
import {
  encodeNetworkTunnelFrame,
  NetworkTunnelCloseReason,
} from "@getpaseo/protocol/network-tunnel";
import {
  browserTunnelCloseCode,
  classifyBrowserTunnelTarget,
  createBrowserTunnelOpener,
} from "./browser-tunnel.js";

const READY = {
  type: "tunnel_ready",
  maxFramePayloadBytes: 65536,
  initialStreamWindowBytes: 262144,
  initialConnectionWindowBytes: 1048576,
};

/**
 * Stands in for a paired computer's door behind `createOwnerRelaySocket`. The real socket only
 * opens after `lyre.owner.admit` succeeded; an unadmitted `tunnel_hello` gets the preview door's
 * denial, which is what the host sent when the desktop skipped owner admission.
 */
function ownerSocket(reply: (frame: { type: string; ticket?: string }) => unknown) {
  const emitter = new EventEmitter();
  const sent: Array<string | Buffer> = [];
  let state = 0;
  const socket: TransportWebSocket & { sent: typeof sent; deliver(data: Buffer): void } = {
    sent,
    get readyState() {
      return state;
    },
    once: emitter.once.bind(emitter),
    on: emitter.on.bind(emitter),
    send: (data, callback) => {
      sent.push(data);
      callback();
      if (typeof data === "string") {
        const response = reply(JSON.parse(data));
        if (response !== undefined)
          queueMicrotask(() =>
            emitter.emit("message", Buffer.from(JSON.stringify(response)), false),
          );
      }
    },
    close: () => {
      if (state === 3) return;
      state = 3;
      emitter.emit("close", 1000, "");
    },
    terminate: () => socket.close(),
    deliver: (data) => emitter.emit("message", data, true),
  };
  queueMicrotask(() => {
    state = 1;
    emitter.emit("open");
  });
  return socket;
}

const relayTarget = "relay://relay.example.test:443/laptop?key=public-key";

describe("browser tunnel to a paired computer", () => {
  test("a relay target opens through owner admission and gets tunnel_ready", async () => {
    const socket = ownerSocket((frame) => (frame.type === "tunnel_hello" ? READY : undefined));
    const factory = vi.fn(() => socket);
    const openPaseoWire = vi.fn();
    const open = createBrowserTunnelOpener({ ownerSocket: factory, openPaseoWire });

    const wire = await open({ serverId: "laptop", target: relayTarget, ticket: "t-1" });

    expect(factory).toHaveBeenCalledWith("laptop", undefined);
    expect(openPaseoWire).not.toHaveBeenCalled();
    expect(socket.sent[0]).toBe(JSON.stringify({ type: "tunnel_hello", ticket: "t-1" }));
    expect(wire.ready).toEqual({
      maxFramePayloadBytes: 65536,
      initialStreamWindowBytes: 262144,
      initialConnectionWindowBytes: 1048576,
    });

    const received: Uint8Array[] = [];
    wire.onBinary((bytes) => received.push(bytes));
    socket.deliver(Buffer.from([1, 2, 3]));
    expect(Array.from(received[0]!)).toEqual([1, 2, 3]);
    await wire.sendBinary(new Uint8Array([4, 5]));
    expect(Buffer.isBuffer(socket.sent[1])).toBe(true);
    expect(Array.from(socket.sent[1] as Buffer)).toEqual([4, 5]);

    const closed = vi.fn();
    wire.onClose(closed);
    wire.close();
    expect(closed).toHaveBeenCalledWith(undefined);
  });

  test("a LAN target pins the saved LAN endpoint, as the session does", async () => {
    const socket = ownerSocket(() => READY);
    const factory = vi.fn(() => socket);
    const open = createBrowserTunnelOpener({ ownerSocket: factory });
    await open({
      serverId: "laptop",
      target: "192.168.1.20:6792",
      ticket: "t-2",
    });
    expect(factory).toHaveBeenCalledWith("laptop", "192.168.1.20:6792");
  });

  test("SSH keeps the default opener: it reaches the host's loopback socket", async () => {
    const factory = vi.fn();
    const wire = {
      ready: READY,
      sendBinary: vi.fn(async () => {}),
      onBinary: vi.fn(() => () => {}),
      onClose: vi.fn(() => () => {}),
      close: vi.fn(),
    };
    const openPaseoWire = vi.fn(async () => wire as never);
    const open = createBrowserTunnelOpener({ ownerSocket: factory, openPaseoWire });
    const target = "ssh://laptop.local";
    const opened = await open({ serverId: "laptop", target, ticket: "t-3" });
    // The diagnostic wrapper delegates to the default wire.
    expect(opened.ready).toBe(READY);
    await opened.sendBinary(new Uint8Array([1]));
    expect(wire.sendBinary).toHaveBeenCalledTimes(1);
    opened.close();
    expect(wire.close).toHaveBeenCalledTimes(1);
    expect(openPaseoWire).toHaveBeenCalledWith({ target, ticket: "t-3" });
    expect(factory).not.toHaveBeenCalled();
  });

  test.each([
    [{ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" }, "PREVIEW_ACCESS_DENIED"],
    [{ type: "lyre.identity.denied", code: "OWNER_ACCESS_REVOKED" }, "OWNER_ACCESS_REVOKED"],
    [{ type: "server_info" }, "TUNNEL_REPLY_UNEXPECTED"],
  ])("a reply that is not a tunnel handshake is a plain failure (%j)", async (reply, code) => {
    const open = createBrowserTunnelOpener({ ownerSocket: () => ownerSocket(() => reply) });
    const error = await open({ serverId: "laptop", target: relayTarget, ticket: "t" }).catch(
      (caught: unknown) => caught as Error & { code?: string },
    );
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe(code);
    expect(error.message).not.toMatch(/invalid_union|discriminator/);
    expect(error.message).toMatch(/computer/i);
  });

  test("the host's tunnel_error keeps its own code and message", async () => {
    const open = createBrowserTunnelOpener({
      ownerSocket: () =>
        ownerSocket(() => ({
          type: "tunnel_error",
          code: "invalid_ticket",
          message: "Tunnel ticket is invalid, expired, or already used",
        })),
    });
    await expect(
      open({ serverId: "laptop", target: relayTarget, ticket: "t" }),
    ).rejects.toMatchObject({
      code: "invalid_ticket",
      message: "Tunnel ticket is invalid, expired, or already used",
    });
  });

  test("an owner door refusal before the tunnel opens names the repair", async () => {
    const socket = new EventEmitter();
    const refused = Object.assign(socket, {
      readyState: 0,
      send: vi.fn(),
      close: vi.fn(),
      terminate: vi.fn(),
    }) as unknown as TransportWebSocket;
    queueMicrotask(() => socket.emit("close", 4003, "OWNER_REPAIR_REQUIRED"));
    const open = createBrowserTunnelOpener({ ownerSocket: () => refused });
    await expect(
      open({ serverId: "laptop", target: relayTarget, ticket: "t" }),
    ).rejects.toMatchObject({
      code: "OWNER_REPAIR_REQUIRED",
      message: expect.stringMatching(/Pair it again/),
    });
  });

  // The proxy manager passes the host so the opener can find this device's pairing for it.
  test("the proxy manager hands the host's serverId to the opener", async () => {
    const opener = vi.fn(async () => {
      throw new Error("stop");
    });
    const manager = createBrowserProxyManager({
      requestTicket: async () => "ticket",
      getSessionForPartition: () => ({
        setProxy: async () => {},
        closeAllConnections: async () => {},
        resolveProxy: async () => "DIRECT",
      }),
      verifySocketOwner: async () => true,
      openTunnelWire: opener,
    });
    await manager
      .ensureHostProxy({ serverId: "laptop", target: relayTarget })
      .catch(() => undefined);
    await vi.waitFor(() => expect(opener).toHaveBeenCalled());
    expect(opener.mock.calls[0]![0]).toMatchObject({ serverId: "laptop", target: relayTarget });
    await manager.disposeAll();
  });

  test("a stream the host refuses is logged with its destination, code and message", async () => {
    const socket = ownerSocket((frame) => (frame.type === "tunnel_hello" ? READY : undefined));
    const log = { warn: vi.fn() };
    const open = createBrowserTunnelOpener({ ownerSocket: () => socket, log });
    const wire = await open({ serverId: "laptop", target: relayTarget, ticket: "t-1" });
    const received = vi.fn();
    wire.onBinary(received);

    await wire.sendBinary(
      encodeNetworkTunnelFrame({ type: "open", streamId: 1, host: "example.com", port: 443 }),
    );
    socket.deliver(
      Buffer.from(
        encodeNetworkTunnelFrame({
          type: "close",
          streamId: 1,
          reason: NetworkTunnelCloseReason.DnsFailed,
          message: "Failed to resolve example.com: ENOTFOUND",
        }),
      ),
    );

    expect(received).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith("[browser-proxy] the host closed a browser connection", {
      serverId: "laptop",
      route: "relay",
      destination: "example.com:443",
      code: "BROWSER_TUNNEL_DNS_FAILED",
      message: "Failed to resolve example.com: ENOTFOUND",
    });
  });

  test("an ordinary end of a stream is not logged", async () => {
    const socket = ownerSocket((frame) => (frame.type === "tunnel_hello" ? READY : undefined));
    const log = { warn: vi.fn() };
    const open = createBrowserTunnelOpener({ ownerSocket: () => socket, log });
    await open({ serverId: "laptop", target: relayTarget, ticket: "t-1" });
    socket.deliver(
      Buffer.from(
        encodeNetworkTunnelFrame({
          type: "close",
          streamId: 1,
          reason: NetworkTunnelCloseReason.RemoteClosed,
        }),
      ),
    );
    expect(log.warn).not.toHaveBeenCalled();
  });

  test("a tunnel the owner door drops after it opened is logged", async () => {
    const socket = ownerSocket((frame) => (frame.type === "tunnel_hello" ? READY : undefined));
    const log = { warn: vi.fn() };
    const open = createBrowserTunnelOpener({ ownerSocket: () => socket, log });
    await open({ serverId: "laptop", target: relayTarget, ticket: "t-1" });
    socket.close();
    expect(log.warn).toHaveBeenCalledWith(
      "[browser-proxy] browser tunnel closed",
      expect.objectContaining({ serverId: "laptop", code: "OWNER_CONNECTION_CLOSED" }),
    );
  });

  test("a tunnel that does not open is logged with its code", async () => {
    const socket = ownerSocket(() => ({
      type: "tunnel_error",
      code: "unauthorized",
      message: "Tunnel ticket is invalid, expired, or already used",
    }));
    const log = { warn: vi.fn() };
    const open = createBrowserTunnelOpener({ ownerSocket: () => socket, log });
    await expect(open({ serverId: "laptop", target: relayTarget, ticket: "t" })).rejects.toThrow();
    expect(log.warn).toHaveBeenCalledWith(
      "[browser-proxy] browser tunnel did not open",
      expect.objectContaining({ serverId: "laptop", route: "relay", code: "unauthorized" }),
    );
  });

  test.each([
    [NetworkTunnelCloseReason.HostUnreachable, "BROWSER_TUNNEL_HOST_UNREACHABLE"],
    [NetworkTunnelCloseReason.PolicyDenied, "BROWSER_TUNNEL_POLICY_DENIED"],
    [NetworkTunnelCloseReason.ConnectRefused, "BROWSER_TUNNEL_CONNECT_REFUSED"],
  ])("close reason %i is named %s", (reason, code) => {
    expect(browserTunnelCloseCode(reason)).toBe(code);
  });
});

describe("which door a browser tunnel takes", () => {
  test.each([
    [
      "a LAN address pins its endpoint",
      "192.168.1.20:6792",
      { kind: "direct", endpoint: "192.168.1.20:6792" },
    ],
    [
      "an overlay (Tailscale) address pins its endpoint",
      "tcp://100.101.102.103:6792",
      { kind: "direct", endpoint: "100.101.102.103:6792" },
    ],
    [
      "a hostname pins its endpoint",
      "laptop.tailnet.ts.net:6792",
      { kind: "direct", endpoint: "laptop.tailnet.ts.net:6792" },
    ],
    ["a relay pairing goes through owner admission, unpinned", relayTarget, { kind: "relay" }],
    ["SSH keeps Paseo's opener", "ssh://devbox:2222", { kind: "ssh" }],
    [
      "a host routed through another daemon keeps Paseo's opener",
      { via: "192.168.1.20:6792", serverId: "srv_b" },
      { kind: "routed" },
    ],
  ])("%s", (_name, target, expected) => {
    expect(classifyBrowserTunnelTarget(target as never)).toEqual(expected);
  });

  test("an overlay target opens through owner admission, pinned to the overlay endpoint", async () => {
    const socket = ownerSocket(() => READY);
    const factory = vi.fn(() => socket);
    const openPaseoWire = vi.fn();
    const open = createBrowserTunnelOpener({ ownerSocket: factory, openPaseoWire });
    await open({ serverId: "laptop", target: "tcp://100.101.102.103:6792", ticket: "t-o" });
    expect(factory).toHaveBeenCalledWith("laptop", "100.101.102.103:6792");
    expect(openPaseoWire).not.toHaveBeenCalled();
  });
});
