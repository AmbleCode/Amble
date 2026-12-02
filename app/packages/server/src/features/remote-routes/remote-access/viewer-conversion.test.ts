import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
  seedLegacyDeveloper,
  verifiedTestIdentity,
} from "../../pairing/client-identity/testing.js";
import { isOwnerPrincipal } from "../../pairing/owner-connection-authority/index.js";
import { RemoteAccess } from "./access.js";
import { isDeveloperRecord, viewerFromDeveloper } from "./viewer-conversion.js";

const homes: string[] = [];
function home() {
  const dir = mkdtempSync(path.join(tmpdir(), "amble-viewer-conversion-"));
  homes.push(dir);
  return dir;
}
afterEach(() => {
  closeTestSnapshots();
  for (const dir of homes.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const grant = { projectId: "approved", workspaceId: "ws", targetId: "app", grant: "view" as const };

describe("a stored Developer record is read as a Viewer (ADR-0146)", () => {
  test("converts on load, writes back as Viewer, keeps the credential and never revokes", () => {
    const dir = home();
    const store = new PairingSnapshot(dir);
    const dev = seedLegacyDeveloper(store, {
      extra: { wakeOnLan: true, nativePreviewGrants: [grant] },
    });
    const linkBefore = store.read().links.find((l) => l.grantId === dev.principalId);

    const revoked = vi.fn();
    const access = new RemoteAccess(store, revoked);

    const admission = access.authenticate(dev.credential);
    expect(admission).toEqual({ principalId: dev.principalId, permissions: [], viewer: true });
    expect(admission.developer).toBeUndefined();
    expect(revoked).not.toHaveBeenCalled();

    const reloaded = new PairingSnapshot(dir).read();
    const stored = reloaded.owners.find((p) => p.id === dev.principalId)!;
    expect(stored.revoked).toBe(false);
    expect(stored.viewer).toBe(true);
    expect(stored.projectIds).toBeUndefined();
    expect(stored.permissions).toEqual(["daemon.read"]);
    expect(stored.wakeOnLan).toBe(false);
    expect(stored.nativePreviewGrants).toEqual([grant]);
    expect(reloaded.links.find((l) => l.grantId === dev.principalId)).toEqual(linkBefore);
    expect(access.wakeAllowed(dev.principalId)).toBe(false);
  });

  test("never widens: no workspace, manage or account authority", () => {
    const store = new PairingSnapshot(home());
    const dev = seedLegacyDeveloper(store);
    const access = new RemoteAccess(store, () => {});
    const admission = access.requirePrincipal(dev.principalId);
    for (const permission of OWNER_PERMISSIONS)
      expect(admission.permissions).not.toContain(permission);
    expect(() => access.requireAccountManager(dev.credential)).toThrow("OWNER_ACCOUNT_DENIED");
    expect(access.allowsAccountOwner(dev.principalId, "11111111-1111-4111-8111-111111111111")).toBe(
      false,
    );
    expect(access.list().find((p) => p.id === dev.principalId)?.projectIds).toBeUndefined();
  });

  test("a converted Viewer is refused every owner, developer, agent, terminal, source and settings gate", () => {
    const store = new PairingSnapshot(home());
    const dev = seedLegacyDeveloper(store);
    const access = new RemoteAccess(store, () => {});
    const admission = access.authenticate(dev.credential);
    expect(isOwnerPrincipal(admission)).toBe(false);
    // Those operations are gated by these permissions; a Viewer holds none of them.
    for (const permission of [
      "workspace.read",
      "workspace.write",
      "workspace.manage",
      "daemon.manage",
      "access.manage",
      "app.share",
      "desktop.use",
    ] as const)
      expect(admission.permissions.includes(permission)).toBe(false);
  });

  test("a record that appears after startup is converted at the next check and its sessions drop", () => {
    const store = new PairingSnapshot(home());
    const revoked = vi.fn();
    const access = new RemoteAccess(store, revoked);
    const dev = seedLegacyDeveloper(store);
    expect(store.read().owners.find((p) => p.id === dev.principalId)?.projectIds).toBeDefined();

    expect(access.requirePrincipal(dev.principalId)).toMatchObject({
      viewer: true,
      permissions: [],
    });
    expect(revoked).toHaveBeenCalledWith(dev.principalId);
    expect(store.read().owners.find((p) => p.id === dev.principalId)?.viewer).toBe(true);
  });

  test("owner records are untouched and revoked or unknown credentials stay denied", () => {
    const store = new PairingSnapshot(home());
    const access = new RemoteAccess(store, () => {});
    const owner = enrollTest(access, access.approve({ permissions: [...OWNER_PERMISSIONS] }).code);
    const dev = seedLegacyDeveloper(store);
    const revokedDev = seedLegacyDeveloper(store, { extra: { revoked: true } });

    expect(
      new RemoteAccess(store, () => {}).requirePrincipal(owner.principalId).permissions,
    ).toEqual(owner.permissions);
    const fresh = new RemoteAccess(store, () => {});
    expect(fresh.requirePrincipal(dev.principalId).viewer).toBe(true);
    expect(() => fresh.authenticate(revokedDev.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
    expect(() => fresh.authenticate("unknown-credential")).toThrow("OWNER_CREDENTIAL_DENIED");
    fresh.revoke(dev.principalId);
    expect(() => fresh.authenticate(dev.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  });

  test("the pure conversion only narrows", () => {
    const store = new PairingSnapshot(home());
    const dev = seedLegacyDeveloper(store);
    const record = store.read().owners.find((p) => p.id === dev.principalId)!;
    expect(isDeveloperRecord(record)).toBe(true);
    const viewer = viewerFromDeveloper(record);
    expect(isDeveloperRecord(viewer)).toBe(false);
    expect(viewer.permissions).toEqual(["daemon.read"]);
    expect(viewer.hash).toBe(record.hash);
  });
});

describe("Developer invitations are retired", () => {
  test("no Developer invitation can be issued or redeemed", () => {
    const access = new RemoteAccess(new PairingSnapshot(home()), () => {});
    expect("approveDeveloper" in access).toBe(false);
    const code = "A".repeat(43);
    expect(() => access.enroll(code, verifiedTestIdentity(code, "owner.enroll"))).toThrow(
      "DEVELOPER_INVITATION_DENIED",
    );
  });
});
