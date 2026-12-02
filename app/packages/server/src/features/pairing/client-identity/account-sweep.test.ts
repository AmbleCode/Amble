import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import type { PairingFaults } from "./snapshot.js";
import { PairingSnapshot, closeTestSnapshots, enrollTest } from "./testing.js";

const OLD = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
const NEW = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const DENIED = "OWNER_CREDENTIAL_DENIED";
const roots: string[] = [];
afterEach(() => {
  closeTestSnapshots();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const failure = (errcode: number) => () => {
  throw Object.assign(new Error("sqlite failure"), { errcode });
};

/** One daemon process over a saved pairing store. */
function start(root: string, faults: PairingFaults = {}) {
  const store = new PairingSnapshot(root, faults);
  const revoked = vi.fn();
  return { store, faults, revoked, owner: new RemoteAccess(store, revoked) };
}

/** A computer with one hand-paired owner device and devices admitted through accounts. */
function paired(...accounts: string[]) {
  const root = mkdtempSync(join(tmpdir(), "amble-account-sweep-"));
  roots.push(root);
  const daemon = start(root);
  const enroll = () =>
    enrollTest(daemon.owner, daemon.owner.approve({ permissions: OWNER_PERMISSIONS }).code);
  const manual = enroll();
  const devices = accounts.map((accountId) => {
    const grant = enroll();
    daemon.store.transaction((state) => {
      const principal = state.owners.find((item) => item.id === grant.principalId)!;
      principal.accountId = accountId;
      principal.wakeOnLan = true;
    });
    return grant;
  });
  return { root, daemon, manual, devices };
}

const markers = (root: string) =>
  readdirSync(root).filter((name) => name.startsWith("account-sweep-pending"));
const stored = (daemon: ReturnType<typeof start>, id: string) =>
  daemon.store.storedOwners().find((item) => item.id === id)!;

test.each([
  ["full disk", 13],
  ["failed write", 10],
  ["locked database", 5],
])("a sign-out sweep that hits a %s is replayed after restart", (_name, errcode) => {
  const { root, daemon, manual, devices } = paired(OLD);
  daemon.faults.beforeCommit = failure(errcode);
  expect(() => daemon.owner.revokeEnrolledAccountOwners(null)).toThrow();
  expect(markers(root)).toHaveLength(1);

  // Restart while the disk is still failing: the account device stays refused.
  const broken = start(root, { beforeCommit: failure(errcode) });
  expect(() => broken.owner.authenticate(devices[0].credential)).toThrow(DENIED);
  expect(() => broken.owner.requirePrincipal(devices[0].principalId)).toThrow(DENIED);
  expect(broken.owner.allowsAccountOwner(devices[0].principalId, OLD)).toBe(false);
  expect(broken.owner.wakeAllowed(devices[0].principalId)).toBe(false);
  expect(broken.store.accountSweepStatus()).toBe("pending");
  // Only the account's devices are refused; a failed replay leaves hand-paired ones working.
  expect(broken.owner.authenticate(manual.credential).principalId).toBe(manual.principalId);
  expect(stored(broken, devices[0].principalId).revoked).toBe(false);

  // Restart with the fault gone: the replay saves the removal.
  const healed = start(root);
  expect(healed.store.accountSweepStatus()).toBe("none");
  expect(markers(root)).toEqual([]);
  expect(stored(healed, devices[0].principalId)).toMatchObject({
    revoked: true,
    wakeOnLan: false,
  });
  expect(() => healed.owner.authenticate(devices[0].credential)).toThrow(DENIED);
  expect(healed.owner.authenticate(manual.credential).principalId).toBe(manual.principalId);
});

test("signing the same account in again cannot restore devices awaiting removal", () => {
  const { root, daemon, devices } = paired(OLD);
  daemon.faults.beforeCommit = failure(13);
  expect(() => daemon.owner.revokeEnrolledAccountOwners(null)).toThrow();
  const broken = start(root, { beforeCommit: failure(13) });
  delete broken.faults.beforeCommit;
  broken.owner.revokeEnrolledAccountOwners(OLD);
  expect(stored(broken, devices[0].principalId).revoked).toBe(true);
  expect(broken.store.accountSweepStatus()).toBe("none");
  expect(markers(root)).toEqual([]);
});

test("a failed account switch removes the old account's devices and keeps the new one's", () => {
  const { root, daemon, devices } = paired(OLD, NEW);
  daemon.faults.beforeCommit = failure(13);
  expect(() => daemon.owner.revokeEnrolledAccountOwners(NEW)).toThrow();
  const broken = start(root, { beforeCommit: failure(13) });
  expect(() => broken.owner.authenticate(devices[0].credential)).toThrow(DENIED);
  expect(broken.owner.authenticate(devices[1].credential).principalId).toBe(devices[1].principalId);
  const healed = start(root);
  expect(stored(healed, devices[0].principalId).revoked).toBe(true);
  expect(stored(healed, devices[1].principalId).revoked).toBe(false);
});

test("a sign-out after an unfinished switch removes every account device", () => {
  const { root, daemon, devices } = paired(OLD, NEW);
  daemon.faults.beforeCommit = failure(13);
  expect(() => daemon.owner.revokeEnrolledAccountOwners(NEW)).toThrow();
  expect(() => daemon.owner.revokeEnrolledAccountOwners(null)).toThrow();
  const broken = start(root, { beforeCommit: failure(13) });
  for (const device of devices)
    expect(() => broken.owner.authenticate(device.credential)).toThrow(DENIED);
});

test("a sweep that cannot read the devices still leaves a pending removal", () => {
  const { root, daemon, devices } = paired(OLD);
  daemon.store.block();
  expect(() => daemon.owner.revokeEnrolledAccountOwners(null)).toThrow();
  expect(markers(root)).toHaveLength(1);
  const healed = start(root);
  expect(() => healed.owner.authenticate(devices[0].credential)).toThrow(DENIED);
});

test("a removal that cannot be recorded is reported and recorded once the disk allows", () => {
  const { root, daemon, devices } = paired(OLD);
  daemon.faults.beforeCommit = failure(13);
  daemon.faults.beforeSweepMarker = () => {
    throw Object.assign(new Error("no space"), { code: "ENOSPC" });
  };
  expect(() => daemon.owner.revokeEnrolledAccountOwners(null)).toThrow();
  expect(daemon.store.accountSweepStatus()).toBe("unsaved");
  expect(markers(root)).toEqual([]);
  delete daemon.faults.beforeSweepMarker;
  expect(daemon.store.accountSweepStatus()).toBe("pending");
  const broken = start(root, { beforeCommit: failure(13) });
  expect(() => broken.owner.authenticate(devices[0].credential)).toThrow(DENIED);
});

test("a sweep that succeeds although it cannot be recorded leaves nothing pending", () => {
  const { daemon, devices } = paired(OLD);
  daemon.faults.beforeSweepMarker = () => {
    throw Object.assign(new Error("no space"), { code: "ENOSPC" });
  };
  daemon.owner.revokeEnrolledAccountOwners(null);
  expect(daemon.store.accountSweepStatus()).toBe("none");
  expect(stored(daemon, devices[0].principalId).revoked).toBe(true);
});

test("a successful sweep and a sweep with nothing to remove leave no marker", () => {
  const { root, daemon, manual } = paired(OLD);
  daemon.owner.revokeEnrolledAccountOwners(null);
  expect(markers(root)).toEqual([]);
  const marked = vi.fn();
  daemon.faults.beforeSweepMarker = marked;
  daemon.faults.beforeCommit = failure(13);
  daemon.owner.revokeEnrolledAccountOwners(null);
  expect(marked).not.toHaveBeenCalled();
  expect(daemon.owner.authenticate(manual.credential).principalId).toBe(manual.principalId);
});
