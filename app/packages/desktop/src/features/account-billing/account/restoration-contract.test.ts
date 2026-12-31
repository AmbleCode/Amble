import { EventEmitter } from "node:events";
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { invitationPermissions } from "@getpaseo/protocol/invitation-permissions";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
} from "@getpaseo/relay/e2ee";
import {
  PairingSnapshot,
  closeTestSnapshots,
} from "../../../../../server/src/features/pairing/client-identity/testing.js";
import { RemoteOwnerAdmission } from "../../../../../server/src/features/remote-routes/remote-access/index.js";
import { createOwnerAccountAuthorizer } from "../../../../../server/src/features/remote-routes/remote-access/owner-account.js";
import { OWNER_PERMISSIONS } from "../../../../../server/src/server/authorization/index.js";
import { runDeviceRestore } from "../../../../../app/src/features/remote-routes/device-restore/restore";
import { createHostDirectoryReader } from "./directory-reader.js";
import { createAccountHostAdmission } from "./host-admission.js";
import { registerRemoteOwnerIpc } from "../../remote-routes/remote-access/index.js";
import { ownerConnections } from "../../remote-routes/remote-access/store.js";

const f = vi.hoisted(() => ({
  home: "",
  handlers: new Map<string, (event: unknown, input: unknown) => Promise<unknown>>(),
  request: vi.fn(),
}));
vi.mock("electron", () => ({
  app: { getPath: () => f.home },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "fixture-keychain",
    encryptString: (text: string) => Buffer.from(text),
    decryptString: (bytes: Buffer) => bytes.toString(),
  },
  ipcMain: {
    handle: (name: string, handler: (event: unknown, input: unknown) => Promise<unknown>) =>
      f.handlers.set(name, handler),
  },
}));
vi.mock("../../remote-routes/remote-access/owner-channel.js", () => ({ ownerRequest: f.request }));
vi.mock("../../remote-routes/remote-access/direct-notifications.js", () => ({
  startDirectPairingNotifications: vi.fn(),
}));
vi.mock("../../remote-routes/remote-access/lan-discovery.js", () => ({
  discoverNearbyHosts: vi.fn(),
  stopNearbyDiscovery: vi.fn(),
  subscribeNearbyHosts: vi.fn(),
}));
vi.mock("../../remote-routes/remote-access/transport.js", () => ({
  createOwnerRelaySocket: vi.fn(),
}));
vi.mock("../../remote-routes/remote-access/preview-connection.js", () => ({
  remotePreviewConnection: vi.fn(),
}));
vi.mock("../../../daemon/local-owner-http.js", () => ({ requestLocalOwner: vi.fn() }));

const user = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const token = "fixture-main-bearer-abcdefghijklmnopqrstuvwxyz";
const offer = {
  serverId: "contract-host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
afterEach(() => {
  f.handlers.clear();
  vi.clearAllMocks();
});

test.each([user, other])(
  "restoration consumes the actual signed host enrollment contract for account %s",
  async (hostAccount) => {
    const home = mkdtempSync(path.join(tmpdir(), "amble-account-restore-contract-"));
    f.home = home;
    const lifetime = new AbortController();
    const authorization = () => ({
      userId: user,
      generation: 1,
      accessToken: token,
      expiresAt: Date.now() + 3_600_000,
      signal: lifetime.signal,
    });
    const directory = createHostDirectoryReader({
      authorization,
      service: {
        list: async () => ({
          entries: [
            {
              offer,
              leaseId: "f".repeat(64),
              expiresAt: new Date(Date.now() + 90_000).toISOString(),
            },
          ],
        }),
      },
    });
    const snapshot = new PairingSnapshot(home);
    const host = new RemoteOwnerAdmission(
      snapshot,
      offer.serverId,
      undefined,
      createOwnerAccountAuthorizer({
        ownerAccountId: () => hostAccount,
        verify: async (supplied) => {
          expect(supplied).toBe(token);
          return { userId: user, sessionId: "33333333-3333-4333-8333-333333333333" };
        },
      }),
      undefined,
      () => offer,
    );
    const peers: EventEmitter[] = [];
    f.request.mockImplementation(
      async (_offer: unknown, input: { type: string; accessToken: string }) => {
        const responses: unknown[] = [];
        let receive: ((response: unknown) => void) | undefined;
        const next = () =>
          responses.length
            ? Promise.resolve(responses.shift())
            : new Promise((resolve) => {
                receive = resolve;
              });
        const peer = Object.assign(new EventEmitter(), {
          send: async (data: string) => {
            const response: unknown = JSON.parse(data);
            if (receive) {
              const done = receive;
              receive = undefined;
              done(response);
            } else responses.push(response);
          },
          close: () => peer.emit("close"),
        });
        peers.push(peer);
        host.attach(
          peer,
          async () => {},
          () => {},
          undefined,
          () => offer,
        );
        const identity = createSigningIdentity();
        peer.emit(
          "message",
          JSON.stringify({
            type: "lyre.identity.challenge",
            operation: "owner.account",
            publicKey: identity.publicKey,
            authorityDigest: identityAuthorityDigest(input.accessToken),
          }),
        );
        const challenge = await next();
        peer.emit(
          "message",
          JSON.stringify({
            ...input,
            identity: { signature: signClientIdentity(identity.seed, challenge) },
          }),
        );
        return next();
      },
    );
    try {
      registerRemoteOwnerIpc(
        () => true,
        () => {},
        () => ({ accessToken: token }),
        createAccountHostAdmission({ authorization, directory }),
      );
      const mainFrame = {};
      const event = { sender: { getType: () => "window", mainFrame }, senderFrame: mainFrame };
      const admit = f.handlers.get("lyre:remote-owner:enrollAccount")!;
      const rendererReplies: unknown[] = [];
      const run = await runDeviceRestore({
        accountUserId: user,
        readDirectory: () => directory.refresh(),
        savedHosts: () => [],
        getAccessToken: async () => {
          throw new Error("renderer must not read bearer");
        },
        enroll: async () => {
          throw new Error("renderer must not send bearer");
        },
        enrollAuthenticated: async (selected) => {
          const result = await admit(event, { offer: selected });
          rendererReplies.push(result);
        },
      });
      if (hostAccount === user) {
        expect(run.restored).toEqual([offer.serverId]);
        const saved = ownerConnections().find(
          (record) => record.offer.serverId === offer.serverId,
        )!;
        expect(saved.accountPaired).toBe(true);
        // The reply names what every released app can read; the computer keeps the full list.
        expect(saved.permissions).toEqual(invitationPermissions(OWNER_PERMISSIONS));
        expect(host.access.authenticate(saved.credential).principalId).toBe(saved.principalId);
        expect(JSON.stringify(rendererReplies)).not.toMatch(
          /fixture-main-bearer|"credential"|"accessToken"|"permissions"/,
        );
        expect(JSON.stringify(rendererReplies)).not.toContain(saved.credential);
      } else {
        expect(run.restored).toEqual([]);
        expect(run.failures).toHaveLength(1);
        expect(ownerConnections()).toEqual([]);
        expect(rendererReplies).toEqual([]);
      }
    } finally {
      for (const peer of peers) peer.emit("close");
      host.close();
      directory.close();
      lifetime.abort();
      closeTestSnapshots();
      for (const file of readdirSync(home)) unlinkSync(path.join(home, file));
      rmdirSync(home);
      f.home = "";
    }
  },
);
