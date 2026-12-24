import { createServer as createHttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import { WebSocket } from "ws";
import { DaemonClient } from "@amble/client/internal/daemon-client";
import {
  decodeNetworkTunnelFrame,
  encodeNetworkTunnelFrame,
  type NetworkTunnelFrame,
} from "@amble/protocol/network-tunnel";
import { loadOrCreateDaemonKeyPair } from "../../../server/daemon-keypair.js";
import { createTestAmbleDaemon, type TestAmbleDaemon } from "../../../server/test-utils/index.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { RemoteAccess } from "./access.js";
import { openRelayChannel, startRelay } from "./relay-testing.js";

// A paired computer's relay door admits an owner before the session server sees a frame
// (index.ts, RemoteOwnerAdmission). The browser tunnel has to go through that admission:
// a bare `tunnel_hello` is not an owner frame and is refused, which reached the desktop
// as a raw "Invalid discriminator value ... tunnel_ready | tunnel_error" schema error.

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  closeTestSnapshots();
});

/** The channel to the host, with its binary replies read as tunnel frames. */
async function openTunnelChannel(input: {
  relayPort: number;
  serverId: string;
  daemonPublicKeyB64: string;
}) {
  const open = await openRelayChannel(cleanups, input);
  const frames = () => open.binaries.map((data) => decodeNetworkTunnelFrame(data));
  const sendFrame = (frame: NetworkTunnelFrame) =>
    open.channel.send(new Uint8Array(encodeNetworkTunnelFrame(frame)).buffer);
  return { channel: open.channel, nextText: open.nextText, sendFrame, frames };
}

async function startPairedHost() {
  const relay = await startRelay(cleanups);
  const daemon: TestAmbleDaemon = await createTestAmbleDaemon({
    relayEnabled: true,
    relayEndpoint: `127.0.0.1:${relay.port}`,
    relayUseTls: false,
  });
  cleanups.push(() => daemon.close());
  await relay.ready;
  // Pair an owner device in the host's own pairing store, as a phone or computer would.
  const snapshot = new PairingSnapshot(daemon.ambleHome);
  // Close this handle before the daemon removes its home (Windows holds open SQLite files).
  cleanups.push(() => snapshot.close());
  const access = new RemoteAccess(snapshot, () => undefined);
  const owner = enrollTest(access, access.approve({ permissions: [...OWNER_PERMISSIONS] }).code);
  const keyPair = await loadOrCreateDaemonKeyPair(daemon.ambleHome);
  // The ticket comes from this host's own Owner session, as the desktop's renderer requests it.
  const control = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    clientId: "browser-tunnel-control",
    webSocketFactory: (url) =>
      new WebSocket(url) as unknown as ReturnType<
        NonNullable<ConstructorParameters<typeof DaemonClient>[0]["webSocketFactory"]>
      >,
  });
  cleanups.push(() => control.close());
  await control.connect();
  const { ticket } = await control.createNetworkTunnelTicket();
  const channel = await openTunnelChannel({
    relayPort: relay.port,
    serverId: daemon.daemon.getServerId(),
    daemonPublicKeyB64: keyPair.publicKeyB64,
  });
  return { owner, ticket, ...channel };
}

test("a bare tunnel_hello over the relay is refused by owner admission, not answered as a tunnel", async () => {
  const host = await startPairedHost();
  await host.channel.send(JSON.stringify({ type: "tunnel_hello", ticket: host.ticket }));
  const reply = await host.nextText(0);
  // This is the reply the desktop's tunnel parser reported as a raw schema error.
  expect(reply?.type).not.toBe("tunnel_ready");
  expect(reply?.type).not.toBe("tunnel_error");
  expect(reply).toMatchObject({ type: "amble.preview.denied" });
}, 60_000);

test("after owner admission the relay carries tunnel_hello to the tunnel and it answers tunnel_ready", async () => {
  const host = await startPairedHost();
  await host.channel.send(
    JSON.stringify({ type: "amble.owner.admit", credential: host.owner.credential }),
  );
  expect(await host.nextText(0)).toMatchObject({ type: "amble.owner.ready" });
  await host.channel.send(JSON.stringify({ type: "tunnel_hello", ticket: host.ticket }));
  expect(await host.nextText(1)).toMatchObject({
    type: "tunnel_ready",
    maxFramePayloadBytes: expect.any(Number),
  });
}, 60_000);

test("an admitted tunnel carries a page from the host's loopback server in binary frames", async () => {
  // Larger than one tunnel frame, so the reply crosses the admitted channel in several pieces.
  const page = "x".repeat(150 * 1024);
  const target = createHttpServer((_req, res) => {
    res.writeHead(200, { "content-length": page.length, connection: "close" });
    res.end(page);
  });
  await new Promise<void>((resolve) => target.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => {
    target.closeAllConnections();
    target.close();
  });
  const host = await startPairedHost();
  await host.channel.send(
    JSON.stringify({ type: "amble.owner.admit", credential: host.owner.credential }),
  );
  expect(await host.nextText(0)).toMatchObject({ type: "amble.owner.ready" });
  await host.channel.send(JSON.stringify({ type: "tunnel_hello", ticket: host.ticket }));
  expect(await host.nextText(1)).toMatchObject({ type: "tunnel_ready" });

  const { port } = target.address() as AddressInfo;
  await host.sendFrame({ type: "open", streamId: 1, host: "127.0.0.1", port });
  await expect
    .poll(() => host.frames().some((frame) => frame.type === "opened"), { timeout: 10_000 })
    .toBe(true);
  await host.sendFrame({
    type: "data",
    streamId: 1,
    data: new TextEncoder().encode(
      "GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    ),
  });
  const body = () =>
    Buffer.concat(
      host.frames().flatMap((frame) => (frame.type === "data" ? [Buffer.from(frame.data)] : [])),
    ).toString("utf8");
  await expect.poll(() => body().endsWith(page), { timeout: 10_000 }).toBe(true);
}, 60_000);

test("owner admission does not stand in for the ticket: a forged ticket still gets tunnel_error", async () => {
  const host = await startPairedHost();
  await host.channel.send(
    JSON.stringify({ type: "amble.owner.admit", credential: host.owner.credential }),
  );
  expect(await host.nextText(0)).toMatchObject({ type: "amble.owner.ready" });
  await host.channel.send(JSON.stringify({ type: "tunnel_hello", ticket: "not-a-ticket" }));
  expect(await host.nextText(1)).toMatchObject({ type: "tunnel_error", code: "invalid_ticket" });
}, 60_000);
