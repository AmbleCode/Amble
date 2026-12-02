import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Socket } from "node:net";
import { WebSocket } from "ws";
import { expect, test, vi } from "vitest";
import {
  createClientChannel,
  exportPublicKey,
  generateKeyPair,
  type Transport,
} from "@getpaseo/relay/e2ee";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
  seedLegacyDeveloper,
} from "../../pairing/client-identity/testing.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { RemoteOwnerAdmission } from "./index.js";
import { startOwnerLanListener } from "./owner-lan-listener.js";
import { DirectPairingRequests } from "./direct-requests.js";
import { OWNER_SESSION_MAX_WIRE_BYTES } from "./owner-lan-limits.js";

// Exercise real encryption, framing and admission on an isolated loopback listener.
vi.mock("./owner-lan-network.js", () => ({
  selectedOwnerLan: () => ({ network: 0, mask: 0 }),
  allowsOwnerLanPeer: () => true,
}));

async function fixture(developer = false) {
  const home = await mkdtemp(join(tmpdir(), "amble-owner-messages-"));
  const store = new PairingSnapshot(home);
  const owner = new RemoteOwnerAdmission(store, "host");
  // `developer` seeds a stored Developer record, which is admitted as a Viewer (ADR-0146).
  const enrolled = developer
    ? seedLegacyDeveloper(store, { projectIds: ["project-a"] })
    : enrollTest(owner.access, owner.access.approve({ permissions: [...OWNER_PERMISSIONS] }).code);
  const key = generateKeyPair();
  const peers: WebSocket[] = [];
  const accepted = vi.fn();
  const received = vi.fn();
  const listener = await startOwnerLanListener({
    selection: { interfaceName: "fixture", address: "127.0.0.1", port: 0 },
    keyPair: key,
    requests: new DirectPairingRequests(),
    accept: (socket) =>
      owner.attach(
        socket,
        async (admission) => {
          accepted(admission);
          // Transport receipt only: never start a provider or write an attachment.
          socket.on("message", (data) => {
            const bytes =
              typeof data === "string" ? Buffer.from(data) : Buffer.from(data as ArrayBuffer);
            const receipt = {
              bytes: bytes.length,
              hash: createHash("sha256").update(bytes).digest("hex"),
            };
            received(receipt);
            void socket.send(JSON.stringify(receipt));
          });
        },
        () => socket.close(4003, "OWNER_ADMISSION_DENIED"),
      ),
  });
  async function connect(encrypted = true) {
    const peer = new WebSocket(`ws://127.0.0.1:${listener.endpoint.port}/api/owner-lan/connect`);
    peers.push(peer);
    const closed = vi.fn();
    peer.on("close", closed);
    peer.on("error", () => {});
    await new Promise<void>((resolve, reject) => {
      peer.once("open", resolve);
      peer.once("error", reject);
    });
    const messages: string[] = [];
    let collecting: (string | ArrayBuffer)[] | undefined;
    const transport: Transport = {
      onmessage: null,
      onclose: null,
      onerror: null,
      send: (data) => {
        if (collecting) {
          collecting.push(data);
          return Promise.resolve();
        }
        return new Promise<void>((resolve, reject) =>
          peer.send(data, (error) => {
            if (error) {
              reject(error);
              return;
            }
            resolve();
          }),
        );
      },
      close: (code, reason) => peer.close(code, reason),
    };
    peer.on("message", (data, binary) => {
      void transport.onmessage?.({
        data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
        isBinary: binary,
      });
    });
    peer.on("close", (code, reason) => transport.onclose?.(code, reason.toString()));
    peer.on("error", (error) => transport.onerror?.(error));
    let ready = false;
    const channel = encrypted
      ? await createClientChannel(transport, exportPublicKey(key.publicKey), {
          onopen: () => {
            ready = true;
          },
          onmessage: (data) => messages.push(String(data)),
        })
      : undefined;
    if (encrypted) await vi.waitFor(() => expect(ready).toBe(true));
    return {
      peer,
      closed,
      channel,
      async burst(data: string[]) {
        const index = messages.length;
        const frames: (string | ArrayBuffer)[] = [];
        collecting = frames;
        try {
          for (const value of data) await channel!.send(value);
        } finally {
          collecting = undefined;
        }
        // Force valid encrypted frames into one TCP read, as after a host stall.
        const socket = (peer as WebSocket & { _socket: Socket })._socket;
        socket.cork();
        for (const frame of frames) peer.send(frame);
        socket.uncork();
        await vi.waitFor(() => expect(messages.length).toBe(index + data.length));
        return messages.slice(index).map((message) => JSON.parse(message));
      },
      async request(data: string | ArrayBuffer) {
        const index = messages.length;
        await channel!.send(data);
        await vi.waitFor(() => {
          expect(messages.length).toBeGreaterThan(index);
        });
        return JSON.parse(messages[index]!);
      },
    };
  }
  return {
    owner,
    enrolled,
    connect,
    accepted,
    received,
    async close() {
      owner.close();
      for (const peer of peers) peer.terminate();
      await listener.close();
      closeTestSnapshots();
      await rm(home, { recursive: true, force: true });
    },
  };
}

test.each([false, true])(
  "admitted control bursts drain in order without a disconnect (developer=%s)",
  async (developer) => {
    const f = await fixture(developer);
    try {
      const client = await f.connect();
      await client.request(
        JSON.stringify({ type: "lyre.owner.admit", credential: f.enrolled.credential }),
      );
      const values = Array.from({ length: 64 }, (_, sequence) =>
        JSON.stringify({ pointer: sequence }),
      );
      expect(await client.burst(values)).toEqual(
        values.map((value) => ({
          bytes: Buffer.byteLength(value),
          hash: createHash("sha256").update(value).digest("hex"),
        })),
      );
      expect(client.closed).not.toHaveBeenCalled();
      await client.request("follow-up");
      f.owner.access.revoke(f.enrolled.principalId);
      await vi.waitFor(() => expect(client.closed).toHaveBeenCalled());
      expect(f.received).toHaveBeenCalledTimes(65);
    } finally {
      await f.close();
    }
  },
);

test.each([false, true])(
  "sustained encrypted control traffic stays ordered across reconnect and denies revoked reopen (developer=%s)",
  async (developer) => {
    const f = await fixture(developer);
    let sent = 0;
    try {
      for (let connection = 0; connection < 3; connection++) {
        const client = await f.connect();
        expect(
          await client.request(
            JSON.stringify({ type: "lyre.owner.admit", credential: f.enrolled.credential }),
          ),
        ).toEqual({ type: "lyre.owner.ready" });
        for (let burst = 0; burst < 8; burst++) {
          const values = Array.from({ length: 64 }, (_, index) =>
            JSON.stringify({
              connection,
              sequence: sent + index,
            }),
          );
          expect(await client.burst(values)).toEqual(
            values.map((value) => ({
              bytes: Buffer.byteLength(value),
              hash: createHash("sha256").update(value).digest("hex"),
            })),
          );
          sent += values.length;
          expect(client.closed).not.toHaveBeenCalled();
        }
        if (connection < 2) client.peer.close();
        else f.owner.access.revoke(f.enrolled.principalId);
        await vi.waitFor(() => expect(client.closed).toHaveBeenCalledOnce());
      }
      const denied = await f.connect();
      expect(
        await denied.request(
          JSON.stringify({ type: "lyre.owner.admit", credential: f.enrolled.credential }),
        ),
      ).toMatchObject({ type: "lyre.identity.denied", code: "OWNER_ADMISSION_DENIED" });
      expect(f.accepted).toHaveBeenCalledTimes(3);
      expect(f.received).toHaveBeenCalledTimes(1_536);
    } finally {
      await f.close();
    }
  },
);

test.each([false, true])(
  "admitted attachment traffic survives LAN send and reconnect (developer=%s)",
  async (developer) => {
    const f = await fixture(developer);
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const client = await f.connect();
        expect(
          await client.request(
            JSON.stringify({ type: "lyre.owner.admit", credential: f.enrolled.credential }),
          ),
        ).toEqual({ type: "lyre.owner.ready" });
        for (const data of [
          JSON.stringify({ attachment: "x".repeat(2 * 1024 * 1024) }),
          new Uint8Array(2 * 1024 * 1024).buffer,
          "small follow-up",
        ]) {
          const bytes = typeof data === "string" ? Buffer.from(data) : Buffer.from(data);
          expect(await client.request(data)).toEqual({
            bytes: bytes.length,
            hash: createHash("sha256").update(bytes).digest("hex"),
          });
          expect(client.closed).not.toHaveBeenCalled();
        }
        if (attempt === 0) client.peer.close();
        else f.owner.access.revoke(f.enrolled.principalId);
        await vi.waitFor(() => expect(client.closed).toHaveBeenCalled());
      }
      expect(f.accepted).toHaveBeenCalledTimes(2);
      if (developer) {
        expect(f.accepted.mock.calls[0]![0].viewer).toBe(true);
        expect(f.accepted.mock.calls[0]![0].developer).toBeUndefined();
      }
      const revoked = await f.connect();
      expect(
        await revoked.request(
          JSON.stringify({ type: "lyre.owner.admit", credential: f.enrolled.credential }),
        ),
      ).toMatchObject({ type: "lyre.identity.denied", code: "OWNER_ADMISSION_DENIED" });
      expect(f.accepted).toHaveBeenCalledTimes(2);
    } finally {
      await f.close();
    }
  },
);

// A header alone must reject the declared size, without buffering its body.
function sendDeclaredFrame(peer: WebSocket, bytes: number, continuation = false) {
  const header = Buffer.alloc(14);
  header[0] = continuation ? 0x80 : 0x82;
  header[1] = 0xff;
  header.writeBigUInt64BE(BigInt(bytes), 2);
  (peer as WebSocket & { _socket: Socket })._socket.write(header);
}

test.each(["handshake", "admission", "fragmented", "session"] as const)(
  "oversized %s frames remain bounded at the parser",
  async (phase) => {
    const f = await fixture();
    try {
      const client = await f.connect(phase === "admission" || phase === "session");
      if (phase === "session")
        await client.request(
          JSON.stringify({ type: "lyre.owner.admit", credential: f.enrolled.credential }),
        );
      if (phase === "fragmented") {
        client.peer.send(Buffer.alloc(700 * 1024), { fin: false });
        sendDeclaredFrame(client.peer, 400 * 1024, true);
      } else {
        sendDeclaredFrame(
          client.peer,
          (phase === "session" ? OWNER_SESSION_MAX_WIRE_BYTES : 1024 * 1024) + 1,
        );
      }
      await vi.waitFor(() => expect(client.closed).toHaveBeenCalled());
      expect(f.accepted).toHaveBeenCalledTimes(phase === "session" ? 1 : 0);
      expect(f.received).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  },
);
