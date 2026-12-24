import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
} from "@amble/relay/e2ee";
import { EventEmitter } from "node:events";
import { createServer, type Server } from "node:net";
import { rmSync as originalrmSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { RemoteOwnerAdmission } from "./index.js";
import { createOwnerAccountAuthorizer } from "./owner-account.js";
import { PrivatePreviewHost } from "../../mobile-viewer/client-preview/host.js";
import { createTempDirSync } from "../../../test-utils/temp-dir.js";

const OWNER_ID = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
const OTHER_ID = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const SESSION_ID = "00000000-0000-4000-8000-000000000001";
const TOKEN = "account-token-abcdefghijklmnopqrstuvwxyz";
const TARGET = { workspaceId: "review-sample", scriptName: "preview" };

const cleanups: Array<() => void | Promise<unknown>> = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

function socket() {
  const sent: string[] = [];
  const peer = Object.assign(new EventEmitter(), {
    sent,
    send: vi.fn(async (data: string) => {
      sent.push(data);
    }),
    close: vi.fn(),
  });
  return peer;
}

function admission(
  home: string,
  owner: string | null,
  verify: (token: string) => { userId: string; sessionId: string },
) {
  const instance = new RemoteOwnerAdmission(
    new PairingSnapshot(home),
    "host",
    undefined,
    createOwnerAccountAuthorizer({
      ownerAccountId: () => owner,
      verify: async (token) => verify(token),
    }),
  );
  const peer = socket();
  instance.attach(peer, vi.fn(), vi.fn(), undefined, () => null);
  return { instance, peer };
}

describe("account-admitted owner preview", () => {
  test("the account that owns the host enrols and immediately reaches a preview lease", async () => {
    const home = createTempDirSync("amble-account-preview-", { cleanup: "manual" });
    cleanups.push(() => rmSync(home, { recursive: true, force: true }));
    const { instance, peer } = admission(home, OWNER_ID, () => ({
      userId: OWNER_ID,
      sessionId: SESSION_ID,
    }));
    cleanups.push(() => {
      peer.emit("close");
      instance.close();
    });

    const key = createSigningIdentity();
    peer.emit(
      "message",
      JSON.stringify({
        type: "amble.identity.challenge",
        operation: "owner.account",
        publicKey: key.publicKey,
        authorityDigest: identityAuthorityDigest(TOKEN),
      }),
    );
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
    const challenge = JSON.parse(peer.sent[0]!);
    peer.emit(
      "message",
      JSON.stringify({
        type: "amble.owner.account",
        accessToken: TOKEN,
        identity: { signature: signClientIdentity(key.seed, challenge) },
        deviceModel: "Reviewer phone",
      }),
    );
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(2));
    const enrolled = JSON.parse(peer.sent[1]!);
    expect(enrolled.permissions).toEqual(
      expect.arrayContaining(["workspace.read", "workspace.write"]),
    );

    const server: Server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("fixture address");

    const preview = new PrivatePreviewHost({
      home,
      pairings: new PairingSnapshot(home),
      serverId: "host",
      launch: async () => undefined,
      resolve: () => ({ runtimeId: "runtime", port: address.port }),
      isConfiguredService: async () => true,
      remote: {
        authenticate: async (credential) => {
          const principal = instance.access.authenticate(credential);
          if (
            !principal.permissions.includes("workspace.read") ||
            !principal.permissions.includes("workspace.write")
          )
            throw new Error("PREVIEW_ACCESS_DENIED");
          return principal.principalId;
        },
        isActive: (principalId) => {
          try {
            return instance.access
              .requirePrincipal(principalId)
              .permissions.includes("workspace.write");
          } catch {
            return false;
          }
        },
      },
    });
    cleanups.push(() => preview.close());
    preview.entitlement.update({
      tier: "premium",
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
    });

    const lease = await new Promise<Record<string, unknown>>((resolve) => {
      const viewer = Object.assign(new EventEmitter(), {
        send: (value: string) => resolve(JSON.parse(value)),
        close: vi.fn(),
      });
      preview.attach(
        viewer,
        JSON.stringify({
          type: "amble.preview.open",
          credential: enrolled.credential,
          remote: TARGET,
        }),
      );
    });
    expect(typeof lease.token).toBe("string");
    expect(typeof lease.expiresAt).toBe("number");
  });

  test("a session for any other account cannot enrol, so it never reaches preview", async () => {
    const home = createTempDirSync("amble-account-preview-other-", { cleanup: "manual" });
    cleanups.push(() => rmSync(home, { recursive: true, force: true }));
    const { instance, peer } = admission(home, OWNER_ID, () => ({
      userId: OTHER_ID,
      sessionId: SESSION_ID,
    }));
    cleanups.push(() => {
      peer.emit("close");
      instance.close();
    });
    const key = createSigningIdentity();
    peer.emit(
      "message",
      JSON.stringify({
        type: "amble.identity.challenge",
        operation: "owner.account",
        publicKey: key.publicKey,
        authorityDigest: identityAuthorityDigest(TOKEN),
      }),
    );
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
    peer.emit(
      "message",
      JSON.stringify({
        type: "amble.owner.account",
        accessToken: TOKEN,
        identity: { signature: signClientIdentity(key.seed, JSON.parse(peer.sent[0]!)) },
      }),
    );
    await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "OWNER_ACCOUNT_DENIED"));
    expect(instance.access.list()).toHaveLength(0);
  });
});

const rmSync: typeof originalrmSync = (...args) => {
  closeTestSnapshots();
  return originalrmSync(...args);
};
