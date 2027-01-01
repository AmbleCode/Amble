import { invitationPermissions } from "@getpaseo/protocol/invitation-permissions";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
  seedLegacyDeveloper,
} from "../../pairing/client-identity/testing.js";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
} from "@getpaseo/relay/e2ee";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync as originalrmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { RemoteOwnerAdmission } from "./index.js";
import { createOwnerAccountAuthorizer } from "./owner-account.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";

// pairingComputerLabel() falls back to "This computer" only when the host
// reports no name. Stub the empty case so the assertion is independent of
// the machine running the suite.
vi.mock("node:os", async (importOriginal) => {
  const os = await importOriginal<typeof import("node:os")>();
  return { ...os, hostname: () => "" };
});

const OWNER_ID = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
const OTHER_ID = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const SESSION_ID = "00000000-0000-4000-8000-000000000001";
const TOKEN = "account-token-abcdefghijklmnopqrstuvwxyz";

interface RelayOffer {
  serverId: string;
  daemonPublicKeyB64: string;
  relayEndpoint: string;
  relayUseTls: boolean;
}

function socket() {
  return Object.assign(new EventEmitter(), {
    send: vi.fn(async (_data: string) => {}),
    close: vi.fn(),
  });
}

function admissionWithOwner(
  home: string,
  owner: string | null,
  verify: (token: string) => Promise<{ userId: string; sessionId: string }>,
  relayOffer: RelayOffer | null = null,
  previewManagement?: {
    list(): Array<{
      id: string;
      label: string;
      target: { workspaceId: string; scriptName: string };
    }>;
    revoke(id: string): void;
  },
) {
  const admission = new RemoteOwnerAdmission(
    new PairingSnapshot(home),
    "host",
    undefined,
    createOwnerAccountAuthorizer({
      ownerAccountId: () => owner,
      verify: async (token, signal) => {
        if (signal.aborted) throw new Error("OWNER_ACCOUNT_DENIED");
        return verify(token);
      },
    }),
    undefined,
    relayOffer ? () => relayOffer : undefined,
    previewManagement,
  );
  const peer = socket();
  const accept = vi.fn(async () => {});
  admission.attach(peer, accept, vi.fn(), undefined, () => relayOffer);
  return { admission, peer, accept };
}

function proveAccount(peer: ReturnType<typeof socket>) {
  const key = createSigningIdentity();
  peer.emit(
    "message",
    JSON.stringify({
      type: "lyre.identity.challenge",
      operation: "owner.account",
      publicKey: key.publicKey,
      authorityDigest: identityAuthorityDigest(TOKEN),
    }),
  );
  return (challenge: unknown) =>
    peer.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.account",
        accessToken: TOKEN,
        identity: { signature: signClientIdentity(key.seed, challenge) },
        deviceModel: "Reviewer phone",
      }),
    );
}

test("a live session for the bound owner account enrolls an owner and returns the relay link", async () => {
  const home = mkdtempSync(join(tmpdir(), "amble-owner-account-"));
  const relayOffer = {
    serverId: "host",
    daemonPublicKeyB64: "pinned-key",
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
  };
  const { admission, peer } = admissionWithOwner(
    home,
    OWNER_ID,
    async (token) => {
      expect(token).toBe(TOKEN);
      return { userId: OWNER_ID, sessionId: SESSION_ID };
    },
    relayOffer,
  );
  try {
    const answer = proveAccount(peer);
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
    answer(JSON.parse(peer.send.mock.calls[0]![0]));
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(2));
    const response = JSON.parse(peer.send.mock.calls[1]![0]);
    expect(response).toMatchObject({
      label: "Reviewer phone",
      permissions: invitationPermissions(OWNER_PERMISSIONS),
      relayOffer,
    });
    expect(admission.access.authenticate(response.credential).principalId).toBe(
      response.principalId,
    );
    expect(peer.close).not.toHaveBeenCalled();
  } finally {
    peer.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a new device signed into the owner account admits without re-pairing on the host", async () => {
  const home = mkdtempSync(join(tmpdir(), "amble-owner-account-device-"));
  const admission = new RemoteOwnerAdmission(
    new PairingSnapshot(home),
    "host",
    undefined,
    createOwnerAccountAuthorizer({
      ownerAccountId: () => OWNER_ID,
      verify: async () => ({ userId: OWNER_ID, sessionId: SESSION_ID }),
    }),
  );
  const peers = [socket(), socket()];
  try {
    const responses: Array<{ principalId: string; credential: string; permissions: string[] }> = [];
    for (const peer of peers) {
      admission.attach(
        peer,
        vi.fn(async () => {}),
        vi.fn(),
      );
      const answer = proveAccount(peer);
      await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
      answer(JSON.parse(peer.send.mock.calls[0]![0]));
      await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(2));
      responses.push(JSON.parse(peer.send.mock.calls[1]![0]));
    }
    // Two distinct device identities, both admitted, neither needing a host-side code.
    expect(responses[0]!.principalId).not.toBe(responses[1]!.principalId);
    expect(admission.access.list()).toHaveLength(2);
    for (const response of responses)
      expect(admission.access.authenticate(response.credential).principalId).toBe(
        response.principalId,
      );
  } finally {
    for (const peer of peers) peer.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("an account-admitted device revokes only itself, leaving a sibling on the same account", async () => {
  const home = mkdtempSync(join(tmpdir(), "amble-owner-account-self-revoke-"));
  const admission = new RemoteOwnerAdmission(
    new PairingSnapshot(home),
    "host",
    undefined,
    createOwnerAccountAuthorizer({
      ownerAccountId: () => OWNER_ID,
      verify: async () => ({ userId: OWNER_ID, sessionId: SESSION_ID }),
    }),
  );
  const peers = [socket(), socket()];
  try {
    const responses: Array<{ principalId: string; credential: string }> = [];
    for (const peer of peers) {
      admission.attach(
        peer,
        vi.fn(async () => {}),
        vi.fn(),
      );
      const answer = proveAccount(peer);
      await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
      answer(JSON.parse(peer.send.mock.calls[0]![0]));
      await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(2));
      responses.push(JSON.parse(peer.send.mock.calls[1]![0]));
    }
    // Each account admission still mints its own per-device principal and
    // credential, so self-revocation works and never touches the account or a
    // sibling device.
    const revoker = socket();
    peers.push(revoker);
    admission.attach(revoker, vi.fn(), vi.fn());
    revoker.emit(
      "message",
      JSON.stringify({ type: "lyre.owner.revoke", credential: responses[0]!.credential }),
    );
    await vi.waitFor(() => expect(revoker.send).toHaveBeenCalledOnce());
    expect(JSON.parse(revoker.send.mock.calls[0]![0])).toEqual({ type: "lyre.owner.revoked" });
    expect(admission.access.list().map((principal) => principal.id)).toEqual([
      responses[1]!.principalId,
    ]);
    expect(() => admission.access.authenticate(responses[0]!.credential)).toThrow(
      "OWNER_CREDENTIAL_DENIED",
    );
    expect(admission.access.authenticate(responses[1]!.credential).principalId).toBe(
      responses[1]!.principalId,
    );
  } finally {
    for (const peer of peers) peer.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a session for any other account is denied and never enrolls", async () => {
  const home = mkdtempSync(join(tmpdir(), "amble-owner-account-other-"));
  const { admission, peer } = admissionWithOwner(home, OWNER_ID, async () => ({
    userId: OTHER_ID,
    sessionId: SESSION_ID,
  }));
  try {
    const answer = proveAccount(peer);
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
    answer(JSON.parse(peer.send.mock.calls[0]![0]));
    await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "OWNER_ACCOUNT_DENIED"));
    expect(JSON.parse(peer.send.mock.calls[1]![0])).toMatchObject({
      type: "lyre.identity.denied",
      code: "OWNER_ACCOUNT_DENIED",
    });
    expect(admission.access.list()).toHaveLength(0);
  } finally {
    peer.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a missing authorizer and an unbound host both fail closed", async () => {
  const home = mkdtempSync(join(tmpdir(), "amble-owner-account-unbound-"));
  const unconfigured = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const unconfiguredPeer = socket();
  try {
    unconfigured.attach(unconfiguredPeer, vi.fn(), vi.fn());
    unconfiguredPeer.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.account",
        accessToken: TOKEN,
        identity: { signature: "" },
      }),
    );
    await vi.waitFor(() =>
      expect(unconfiguredPeer.close).toHaveBeenCalledWith(4003, "OWNER_ADMISSION_DENIED"),
    );
    unconfiguredPeer.emit("close");
    unconfigured.close();
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an unbound host denies a well-formed account enrollment", async () => {
  const home = mkdtempSync(join(tmpdir(), "amble-owner-account-null-"));
  const { admission, peer } = admissionWithOwner(home, null, async () => ({
    userId: OWNER_ID,
    sessionId: SESSION_ID,
  }));
  try {
    const answer = proveAccount(peer);
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
    answer(JSON.parse(peer.send.mock.calls[0]![0]));
    await vi.waitFor(() => expect(peer.close).toHaveBeenCalledWith(4003, "OWNER_ACCOUNT_DENIED"));
    expect(JSON.parse(peer.send.mock.calls[1]![0])).toMatchObject({
      type: "lyre.identity.denied",
      code: "OWNER_ACCOUNT_DENIED",
    });
    expect(admission.access.list()).toHaveLength(0);
  } finally {
    peer.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("a paired owner with the host account manages this host, while another account is denied", async () => {
  const home = mkdtempSync(join(tmpdir(), "amble-owner-manage-"));
  const offer = {
    serverId: "host",
    daemonPublicKeyB64: "pinned-key",
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
  };
  const previewManagement = {
    list: vi.fn(() => [
      {
        id: "viewer-1",
        label: "Alex phone",
        target: { workspaceId: "notes", scriptName: "dev" },
        pairedBy: "This computer",
        pairedAt: 1,
        lastSeenAt: 2,
      },
    ]),
    revoke: vi.fn(),
    setDesktopAccess: vi.fn(),
  };
  const { admission, peer } = admissionWithOwner(
    home,
    OWNER_ID,
    async (token) => {
      if (token !== TOKEN) throw new Error("OWNER_ACCOUNT_DENIED");
      return { userId: OWNER_ID, sessionId: SESSION_ID };
    },
    offer,
    previewManagement,
  );
  const attach = (candidate: ReturnType<typeof socket>) =>
    admission.attach(candidate, vi.fn(), vi.fn(), undefined, () => offer);
  try {
    const answer = proveAccount(peer);
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(1));
    answer(JSON.parse(peer.send.mock.calls[0]![0]));
    await vi.waitFor(() => expect(peer.send).toHaveBeenCalledTimes(2));
    const accountCredential = JSON.parse(peer.send.mock.calls[1]![0]).credential as string;
    peer.emit("close");

    const manual = enrollTest(
      admission.access,
      admission.access.approve({ permissions: [...OWNER_PERMISSIONS] }).code,
    );
    // ADR-0121: the owner credential alone authorizes management. A token for another
    // account, or no token at all, neither blocks nor grants anything.
    for (const extra of [{ accessToken: "other-account-token-abcdefghijklmnop" }, {}]) {
      const accountless = socket();
      attach(accountless);
      accountless.emit(
        "message",
        JSON.stringify({
          type: "lyre.owner.manage",
          action: "list",
          credential: manual.credential,
          ...extra,
        }),
      );
      await vi.waitFor(() => expect(accountless.send).toHaveBeenCalledOnce());
      expect(JSON.parse(accountless.send.mock.calls[0]![0])).toMatchObject({
        type: "lyre.owner.managed",
        action: "list",
      });
      accountless.emit("close");
    }

    // A stored Developer record is a Viewer and never manages the host.
    const developer = seedLegacyDeveloper(new PairingSnapshot(home), { projectIds: ["proj"] });
    const developerDenied = socket();
    attach(developerDenied);
    developerDenied.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.manage",
        action: "list",
        credential: developer.credential,
        accessToken: TOKEN,
      }),
    );
    await vi.waitFor(() =>
      expect(developerDenied.close).toHaveBeenCalledWith(4003, "OWNER_ACCOUNT_DENIED"),
    );
    developerDenied.emit("close");

    const listed = socket();
    attach(listed);
    listed.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.manage",
        action: "list",
        credential: manual.credential,
        accessToken: TOKEN,
      }),
    );
    await vi.waitFor(() => expect(listed.send).toHaveBeenCalledOnce());
    expect(JSON.parse(listed.send.mock.calls[0]![0])).toMatchObject({
      type: "lyre.owner.managed",
      action: "list",
      serverId: "host",
      users: [{ id: "viewer-1", label: "Alex phone", workspaceId: "notes", scriptName: "dev" }],
    });
    listed.emit("close");

    const detailed = socket();
    attach(detailed);
    detailed.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.manage",
        action: "list",
        credential: manual.credential,
        accessToken: TOKEN,
        includePairingFacts: true,
      }),
    );
    await vi.waitFor(() => expect(detailed.send).toHaveBeenCalledOnce());
    const detailedList = JSON.parse(detailed.send.mock.calls[0]![0]);
    expect(
      detailedList.principals.find((item: { id: string }) => item.id === manual.principalId),
    ).toMatchObject({ pairedBy: "This computer", pairedAt: expect.any(Number) });
    expect(detailedList.users[0]).toMatchObject({
      pairedBy: "This computer",
      pairedAt: 1,
      lastSeenAt: 2,
    });
    detailed.emit("close");

    const desktopGrant = socket();
    attach(desktopGrant);
    desktopGrant.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.manage",
        action: "desktop-access",
        credential: manual.credential,
        accessToken: TOKEN,
        principalId: "viewer-1",
        enabled: true,
      }),
    );
    await vi.waitFor(() => expect(desktopGrant.send).toHaveBeenCalledOnce());
    expect(previewManagement.setDesktopAccess).not.toHaveBeenCalled();
    expect(JSON.parse(desktopGrant.send.mock.calls[0]![0])).toEqual({
      type: "lyre.identity.denied",
      code: "DESKTOP_ACCESS_DENIED",
    });
    desktopGrant.emit("close");

    const malformedUnauthenticated = socket();
    attach(malformedUnauthenticated);
    malformedUnauthenticated.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.manage",
        action: "desktop-access",
        credential: developer.credential,
        accessToken: TOKEN,
        principalId: 42,
        enabled: "yes",
      }),
    );
    await vi.waitFor(() =>
      expect(malformedUnauthenticated.close).toHaveBeenCalledWith(4003, "OWNER_ACCOUNT_DENIED"),
    );
    expect(previewManagement.setDesktopAccess).not.toHaveBeenCalled();
    malformedUnauthenticated.emit("close");

    const approving = socket();
    attach(approving);
    approving.emit(
      "message",
      JSON.stringify({
        // A later release writes the Amble spelling; this host reads both.
        type: "amble.owner.manage",
        action: "approve",
        credential: manual.credential,
        accessToken: TOKEN,
        label: "New PC",
      }),
    );
    await vi.waitFor(() => expect(approving.send).toHaveBeenCalledOnce());
    // COMPAT(desktopControl): the link never names desktop.control; the saved record carries it.
    expect(JSON.parse(approving.send.mock.calls[0]![0])).toMatchObject({
      action: "approve",
      invitation: {
        kind: "amble-owner-v1",
        offer,
        permissions: invitationPermissions(OWNER_PERMISSIONS),
      },
    });
    approving.emit("close");

    const revoking = socket();
    attach(revoking);
    revoking.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.manage",
        action: "revoke",
        credential: accountCredential,
        accessToken: TOKEN,
        principalId: manual.principalId,
        kind: "owner",
      }),
    );
    await vi.waitFor(() => expect(revoking.send).toHaveBeenCalledOnce());
    expect(admission.access.list().some((item) => item.id === manual.principalId)).toBe(false);
    revoking.emit("close");

    const revokeUser = socket();
    attach(revokeUser);
    revokeUser.emit(
      "message",
      JSON.stringify({
        type: "lyre.owner.manage",
        action: "revoke",
        credential: accountCredential,
        accessToken: TOKEN,
        principalId: "viewer-1",
        kind: "user",
      }),
    );
    await vi.waitFor(() => expect(revokeUser.send).toHaveBeenCalledOnce());
    expect(previewManagement.revoke).toHaveBeenCalledExactlyOnceWith("viewer-1");
    revokeUser.emit("close");
  } finally {
    peer.emit("close");
    admission.close();
    rmSync(home, { recursive: true, force: true });
  }
});

const rmSync: typeof originalrmSync = (...args) => {
  closeTestSnapshots();
  return originalrmSync(...args);
};
