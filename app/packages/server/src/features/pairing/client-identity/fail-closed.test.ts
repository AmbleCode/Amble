import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import type { PairingFaults } from "./snapshot.js";
import { PairingSnapshot, closeTestSnapshots, enrollTest } from "./testing.js";

const REPAIR = "PAIRING_STORAGE_REPAIR_REQUIRED";
const OLD_ACCOUNT = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
const APP = { workspaceId: "workspace", scriptName: "web" };
const roots: string[] = [];
afterEach(() => {
  closeTestSnapshots();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const sqliteError = (errcode: number) => Object.assign(new Error("sqlite failure"), { errcode });

interface Database {
  exec(sql: string): void;
  prepare(sql: string): unknown;
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "amble-fail-closed-"));
  roots.push(root);
  const faults: PairingFaults = {};
  const store = new PairingSnapshot(root, faults);
  const revoked = vi.fn();
  const owner = new RemoteAccess(store, revoked);
  const preview = new PreviewAccess(store, revoked);
  const database = (store as unknown as { database: Database }).database;
  return {
    store,
    owner,
    preview,
    revoked,
    database,
    failCommits(errcode: number) {
      faults.beforeCommit = () => {
        throw sqliteError(errcode);
      };
    },
    heal() {
      delete faults.beforeCommit;
    },
    enrollOwner: () => enrollTest(owner, owner.approve({ permissions: OWNER_PERMISSIONS }).code),
    sharePreview: () => enrollTest(preview, preview.approve("Phone", APP)),
    /** An owner device admitted through an account, as account sign-in leaves it. */
    enrollAccountOwner() {
      const grant = enrollTest(owner, owner.approve({ permissions: OWNER_PERMISSIONS }).code);
      store.transaction((state) => {
        state.owners.find((item) => item.id === grant.principalId)!.accountId = OLD_ACCOUNT;
      });
      return grant;
    },
  };
}

test.each([
  ["full disk", 13],
  ["failed write", 10],
])("a manual revoke that hits a %s blocks the store", (_name, errcode) => {
  const f = fixture();
  const grant = f.enrollOwner();
  f.failCommits(errcode);
  expect(() => f.owner.revoke(grant.principalId)).toThrow(REPAIR);
  f.heal();
  expect(f.revoked).toHaveBeenCalledWith(grant.principalId);
  expect(() => f.owner.authenticate(grant.credential)).toThrow(REPAIR);
});

test("a revoke that cannot begin its transaction blocks the store", () => {
  const f = fixture();
  const grant = f.enrollOwner();
  const exec = f.database.exec.bind(f.database);
  const spy = vi.spyOn(f.database, "exec").mockImplementation((sql) => {
    if (sql.startsWith("BEGIN")) throw sqliteError(10);
    exec(sql);
  });
  expect(() => f.owner.revoke(grant.principalId)).toThrow(REPAIR);
  spy.mockRestore();
  expect(() => f.owner.authenticate(grant.credential)).toThrow(REPAIR);
});

test.each([
  ["full disk", 13],
  ["locked database", 5],
])("an account sign-out sweep that hits a %s reports it and blocks", (_name, errcode) => {
  const f = fixture();
  const first = f.enrollAccountOwner();
  const second = f.enrollAccountOwner();
  f.failCommits(errcode);
  expect(() => f.owner.revokeEnrolledAccountOwners(null)).toThrow(REPAIR);
  f.heal();
  // Every stale device is still attempted, so each one's live sessions end.
  expect(f.revoked).toHaveBeenCalledWith(first.principalId);
  expect(f.revoked).toHaveBeenCalledWith(second.principalId);
  expect(() => f.owner.authenticate(first.credential)).toThrow(REPAIR);
  expect(() => f.owner.authenticate(second.credential)).toThrow(REPAIR);
});

test("an account sign-out sweep that cannot read the devices blocks the store", () => {
  const f = fixture();
  const grant = f.enrollAccountOwner();
  const spy = vi.spyOn(f.database, "prepare").mockImplementation(() => {
    throw sqliteError(10);
  });
  expect(() => f.owner.revokeEnrolledAccountOwners(null)).toThrow(REPAIR);
  spy.mockRestore();
  expect(() => f.owner.authenticate(grant.credential)).toThrow(REPAIR);
});

test("a sweep with no stale account device writes nothing, even on a full disk", () => {
  const f = fixture();
  const grant = f.enrollOwner();
  f.failCommits(13);
  f.owner.revokeEnrolledAccountOwners(null);
  expect(f.owner.authenticate(grant.credential).principalId).toBe(grant.principalId);
});

test("a shared-app removal that cannot be saved leaves the app unusable", () => {
  const f = fixture();
  const grant = f.sharePreview();
  f.failCommits(13);
  expect(() => f.preview.revoke(grant.id)).toThrow(REPAIR);
  f.heal();
  expect(f.revoked).toHaveBeenCalledWith(grant.id);
  expect(() => f.preview.authenticate(grant.credential)).toThrow(REPAIR);
  expect(() => f.preview.allows(grant.id, APP)).toThrow(REPAIR);
});

test("turning Wake-on-LAN off fails closed; turning it on fails only that call", () => {
  const f = fixture();
  const grant = f.enrollOwner();
  f.failCommits(13);
  expect(() => f.owner.setWakeEnabled(grant.principalId, true)).toThrow(REPAIR);
  expect(f.owner.authenticate(grant.credential).principalId).toBe(grant.principalId);
  expect(() => f.owner.setWakeEnabled(grant.principalId, false)).toThrow(REPAIR);
  expect(() => f.owner.authenticate(grant.credential)).toThrow(REPAIR);
});

test("writes that remove no access fail only their own call on a full disk", () => {
  const f = fixture();
  const grant = f.enrollOwner();
  const shared = f.sharePreview();
  const code = f.owner.approve({ permissions: OWNER_PERMISSIONS }).code;
  const appCode = f.preview.approve("Tablet", APP);
  const key = f.store.read().links.find((link) => link.grantId === grant.principalId)!.publicKey;
  f.failCommits(13);
  expect(() => enrollTest(f.owner, code)).toThrow(REPAIR);
  expect(() => enrollTest(f.preview, appCode)).toThrow(REPAIR);
  expect(() => f.owner.markSeen(grant.principalId)).toThrow(REPAIR);
  expect(() => f.preview.markSeen(shared.id)).toThrow(REPAIR);
  expect(() => f.store.link("owner", grant.principalId, key)).toThrow(REPAIR);
  f.heal();
  expect(f.owner.authenticate(grant.credential).principalId).toBe(grant.principalId);
  expect(f.preview.allows(shared.id, APP)).toBe(true);
});

test.each([
  ["SQLITE_IOERR_DATA", 8202],
  ["SQLITE_IOERR_CORRUPTFS", 8458],
])("%s is damage: it blocks reads and additive writes", (_name, errcode) => {
  const write = fixture();
  const grant = write.enrollOwner();
  write.failCommits(errcode);
  expect(() => write.owner.markSeen(grant.principalId)).toThrow(REPAIR);
  write.heal();
  expect(() => write.owner.authenticate(grant.credential)).toThrow(REPAIR);

  const read = fixture();
  const other = read.enrollOwner();
  const spy = vi.spyOn(read.database, "prepare").mockImplementation(() => {
    throw sqliteError(errcode);
  });
  expect(() => read.store.read()).toThrow(REPAIR);
  spy.mockRestore();
  expect(() => read.owner.authenticate(other.credential)).toThrow(REPAIR);
});
