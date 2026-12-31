// The ways a new device reaches a computer, each against a real running daemon: the daemon makes
// the code, the app's own parsers read it, and the app's client connects. The list of connection
// methods and what is checked by hand is in docs/connection-testing.md.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { WebSocket } from "ws";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { parseOwnerInvitation } from "@getpaseo/protocol/connection-offer";
import { isSameInvitationGrant } from "@getpaseo/protocol/invitation-permissions";
import { createSigningIdentity, performIdentityOperation } from "@getpaseo/relay/e2ee";
import { createTestPaseoDaemon } from "../../../server/test-utils/index.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { hashDaemonPassword } from "../../../server/auth.js";
import { createTempDirSync, removeTempDir } from "../../../test-utils/temp-dir.js";
import { closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { openRelayChannel, startRelay } from "./relay-testing.js";

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  closeTestSnapshots();
});

type ClientSocket = ReturnType<
  NonNullable<ConstructorParameters<typeof DaemonClient>[0]["webSocketFactory"]>
>;

function directClient(port: number, password?: string) {
  const client = new DaemonClient({
    url: `ws://127.0.0.1:${port}/ws`,
    clientId: `direct-${Math.random()}`,
    ...(password ? { password } : {}),
    reconnect: { enabled: false },
    webSocketFactory: (url, options) =>
      new WebSocket(url, options?.protocols, {
        headers: options?.headers,
      }) as unknown as ClientSocket,
  });
  cleanups.push(() => client.close());
  return client;
}

async function startHost() {
  const relay = await startRelay(cleanups);
  const root = createTempDirSync("amble-connections-", { cleanup: "manual" });
  cleanups.push(() => removeTempDir(root));
  const boot = () =>
    createTestPaseoDaemon({
      paseoHomeRoot: root,
      cleanup: false,
      relayEnabled: true,
      relayEndpoint: `127.0.0.1:${relay.port}`,
      relayUseTls: false,
    });
  let daemon = await boot();
  cleanups.push(() => daemon.close());
  await relay.ready;
  const owner = directClient(daemon.port);
  await owner.connect();

  /** The link exactly as Pair a device and the CLI get it, and as the QR code encodes it. */
  const pairingLink = async () => {
    const offer = await owner.getDaemonPairingOffer({
      approval: { label: "Phone", permissions: [...OWNER_PERMISSIONS] },
    });
    return offer.url!;
  };

  /** What the app does with a scanned or pasted link: parse, dial the relay, redeem. */
  const redeem = async (link: string) => {
    const invitation = parseOwnerInvitation(link);
    const channel = await openRelayChannel(cleanups, {
      relayPort: relay.port,
      serverId: invitation.offer.serverId,
      daemonPublicKeyB64: invitation.offer.daemonPublicKeyB64,
    });
    let replies = 0;
    const reply = (await performIdentityOperation(
      async (message) => {
        await channel.channel.send(JSON.stringify(message));
        return channel.nextText(replies++);
      },
      createSigningIdentity(),
      invitation.offer.serverId,
      "owner.enroll",
      invitation.code,
      { type: "lyre.owner.enroll", code: invitation.code },
    )) as { credential?: string; permissions?: string[] };
    return { invitation, reply };
  };

  /** A later connection with the saved credential, ending in a working session. */
  const reconnect = async (invitationLink: string, credential: string) => {
    const { offer } = parseOwnerInvitation(invitationLink);
    const channel = await openRelayChannel(cleanups, {
      relayPort: relay.port,
      serverId: offer.serverId,
      daemonPublicKeyB64: offer.daemonPublicKeyB64,
    });
    await channel.channel.send(JSON.stringify({ type: "lyre.owner.admit", credential }));
    const ready = await channel.nextText(0);
    if (ready?.type !== "lyre.owner.ready") throw new Error("OWNER_ADMISSION_DENIED");
    const client = new DaemonClient({
      url: "ws://relay.invalid/ws",
      clientId: `relayed-${Math.random()}`,
      reconnect: { enabled: false },
      transportFactory: () => channel.transport(),
    });
    cleanups.push(() => client.close());
    await client.connect();
    return client;
  };

  return {
    pairingLink,
    redeem,
    reconnect,
    restart: async () => {
      await owner.close();
      await daemon.close();
      daemon = await boot();
      cleanups.push(() => daemon.close());
    },
  };
}

test("QR code or pairing link over the relay: pairs, connects and survives a restart", async () => {
  const host = await startHost();
  const link = await host.pairingLink();
  const { invitation, reply } = await host.redeem(link);
  expect(isSameInvitationGrant(reply.permissions!, invitation.permissions)).toBe(true);
  const client = await host.reconnect(link, reply.credential!);
  await expect(client.fetchWorkspaces()).resolves.toBeDefined();

  await host.restart();
  await vi.waitFor(
    async () => {
      const again = await host.reconnect(link, reply.credential!);
      await again.fetchWorkspaces();
    },
    { timeout: 30_000, interval: 1000 },
  );
});

test("relay pairing refuses a used code and an unknown credential", async () => {
  const host = await startHost();
  const link = await host.pairingLink();
  expect((await host.redeem(link)).reply.credential).toBeDefined();
  await expect(host.redeem(link)).rejects.toThrow("OWNER_INVITATION_DENIED");
  await expect(host.reconnect(link, "not-a-credential")).rejects.toThrow("OWNER_ADMISSION_DENIED");
});

test("direct address: connects with the password and refuses a wrong one", async () => {
  const daemon = await createTestPaseoDaemon({
    auth: { password: hashDaemonPassword("correct-password") },
  });
  cleanups.push(() => daemon.close());
  await directClient(daemon.port, "correct-password").connect();
  await expect(directClient(daemon.port, "wrong").connect()).rejects.toThrow();
});

test("direct address: connects without a password and fails when nothing listens", async () => {
  const daemon = await createTestPaseoDaemon();
  cleanups.push(() => daemon.close());
  const client = directClient(daemon.port);
  await client.connect();
  await expect(client.fetchWorkspaces()).resolves.toBeDefined();

  const closed = createServer();
  await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
  const { port } = closed.address() as AddressInfo;
  await new Promise<void>((resolve) => closed.close(() => resolve()));
  await expect(directClient(port).connect()).rejects.toThrow();
});
