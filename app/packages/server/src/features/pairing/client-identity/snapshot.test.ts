import { afterEach, expect, test } from "vitest";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { createSigningIdentity } from "@getpaseo/relay/e2ee";
import {
  verifiedTestIdentity,
  enrollTest,
  PairingSnapshot,
  closeTestSnapshots,
  pairingTestSql,
} from "./testing.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { createHash } from "node:crypto";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
const homes: string[] = [];
const home = () => {
  const value = createTempDirSync("amble-identity-", { cleanup: "manual" });
  homes.push(value);
  return value;
};
afterEach(() => {
  closeTestSnapshots();
  for (const value of homes.splice(0)) removeTempDirSync(value);
});
const target = { workspaceId: "workspace", scriptName: "dev" };
test("cross-family enrollment serializes count19, denies21 without consuming approval, deduplicates only proven keys", async () => {
  const store = new PairingSnapshot(home()),
    owner = new RemoteAccess(store, () => {}),
    preview = new PreviewAccess(store, () => {});
  for (let index = 0; index < 19; index++) enrollTest(preview, preview.approve("client", target));
  const code = owner.approve({ permissions: OWNER_PERMISSIONS }).code;
  const viewerCode = preview.approve("twentieth", target);
  const key = createSigningIdentity();
  const results = await Promise.allSettled([
    Promise.resolve().then(() =>
      owner.enroll(code, verifiedTestIdentity(code, "owner.enroll", key)),
    ),
    Promise.resolve().then(() =>
      preview.enroll(viewerCode, verifiedTestIdentity(viewerCode, "preview.enroll")),
    ),
  ]);
  expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
  expect(store.count()).toBe(20);
  // Same still-valid approval may be used with the already-proven installation key.
  const grant = preview.enroll(viewerCode, verifiedTestIdentity(viewerCode, "preview.enroll", key));
  expect(store.count()).toBe(20);
  preview.revoke(grant.id);
  expect(store.count()).toBe(20);
});
test("legacy bytes survive migration, distinct legacy grants do not merge, missing active state never falls back", () => {
  const root = home(),
    legacy = JSON.stringify([
      {
        id: "old",
        label: "Same",
        hash: "a".repeat(64),
        permissions: OWNER_PERMISSIONS,
        revoked: false,
      },
    ]);
  writeFileSync(path.join(root, "remote-access.json"), legacy);
  const store = new PairingSnapshot(root);
  expect(store.count()).toBe(1);
  expect(readFileSync(path.join(root, "remote-access.json"), "utf8")).toBe(legacy);
  const backup = pairingTestSql(
    root,
    "SELECT bytes FROM legacy_backup WHERE name=?",
    "remote-access.json",
  ) as { bytes: Uint8Array };
  expect(Buffer.from(backup.bytes).toString()).toBe(legacy);
  store.close();
  unlinkSync(path.join(root, "client-pairings.v1.sqlite"));
  expect(() => new PairingSnapshot(root)).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
});
test("committed revocation survives failure before caller acknowledgement and restart", () => {
  const root = home();
  let fail = false;
  const store = new PairingSnapshot(root, {
    afterCommit() {
      if (fail) throw new Error("crash before acknowledgement");
    },
  });
  const owner = new RemoteAccess(store, () => {}),
    grant = enrollTest(owner, owner.approve({ permissions: OWNER_PERMISSIONS }).code);
  fail = true;
  expect(() => owner.revoke(grant.principalId)).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  expect(() => owner.authenticate(grant.credential)).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  const restored = new RemoteAccess(new PairingSnapshot(root), () => {});
  expect(() => restored.authenticate(grant.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
});
test("overlimit legacy remains intact and corrupted recovery blocks rather than reactivating legacy", () => {
  const root = home();
  writeFileSync(
    path.join(root, "remote-access.json"),
    JSON.stringify(
      Array.from({ length: 21 }, (_, index) => ({
        id: String(index),
        label: "same",
        hash: "a".repeat(64),
        permissions: OWNER_PERMISSIONS,
        revoked: false,
      })),
    ),
  );
  const store = new PairingSnapshot(root);
  expect(store.count()).toBe(21);
  const preview = new PreviewAccess(store, () => {}),
    code = preview.approve("new", target);
  expect(() => preview.enroll(code, verifiedTestIdentity(code, "preview.enroll"))).toThrow(
    "PAIRING_LIMIT_REACHED",
  );
  store.close();
  writeFileSync(path.join(root, "client-pairings.v1.sqlite"), "corrupt");
  expect(() => new PairingSnapshot(root)).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
});
test("explicit legacy linking preserves independent authority and refuses rekey or revoked revival", () => {
  const root = home(),
    hash = (value: string) => createHash("sha256").update(value).digest("hex");
  writeFileSync(
    path.join(root, "remote-access.json"),
    JSON.stringify([
      {
        id: "owner",
        label: "old",
        hash: hash("owner-secret"),
        permissions: OWNER_PERMISSIONS,
        revoked: false,
      },
    ]),
  );
  writeFileSync(
    path.join(root, "client-preview-access.json"),
    JSON.stringify([
      { id: "viewer", label: "old", hash: hash("viewer-secret"), target, revoked: false },
    ]),
  );
  const store = new PairingSnapshot(root),
    owner = new RemoteAccess(store, () => {}),
    preview = new PreviewAccess(store, () => {}),
    key = createSigningIdentity();
  expect(store.count()).toBe(2);
  owner.link("owner-secret", verifiedTestIdentity("owner-secret", "owner.link", key));
  preview.link("viewer-secret", verifiedTestIdentity("viewer-secret", "preview.link", key));
  expect(store.count()).toBe(1);
  expect(owner.authenticate("owner-secret").permissions).toEqual(OWNER_PERMISSIONS);
  expect(preview.authenticate("viewer-secret").target).toEqual(target);
  expect(() =>
    owner.link("owner-secret", verifiedTestIdentity("owner-secret", "owner.link")),
  ).toThrow("PAIRING_REAPPROVAL_REQUIRED");
  preview.revoke("viewer");
  expect(() =>
    preview.link("viewer-secret", verifiedTestIdentity("viewer-secret", "preview.link", key)),
  ).toThrow("PREVIEW_ACCESS_DENIED");
  expect(store.count()).toBe(1);
  expect(owner.authenticate("owner-secret").principalId).toBe("owner");
});
test("two handles reread the committed authority under SQLite writer lock", () => {
  const root = home(),
    first = new PairingSnapshot(root),
    second = new PairingSnapshot(root);
  const owner = new RemoteAccess(first, () => {}),
    preview = new PreviewAccess(second, () => {});
  const principal = enrollTest(owner, owner.approve({ permissions: OWNER_PERMISSIONS }).code);
  const device = enrollTest(preview, preview.approve("viewer", target));
  expect(first.count()).toBe(2);
  expect(second.count()).toBe(2);
  expect(owner.authenticate(principal.credential).principalId).toBe(principal.principalId);
  expect(preview.authenticate(device.credential).id).toBe(device.id);
});
test("failure before commit is unacknowledged and blocks current admission without claiming revocation persisted", () => {
  const root = home();
  let fail = false;
  const store = new PairingSnapshot(root, {
      beforeCommit() {
        if (fail) throw new Error();
      },
    }),
    owner = new RemoteAccess(store, () => {});
  const grant = enrollTest(owner, owner.approve({ permissions: OWNER_PERMISSIONS }).code);
  fail = true;
  expect(() => owner.revoke(grant.principalId)).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  expect(() => owner.authenticate(grant.credential)).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  const reopened = new RemoteAccess(new PairingSnapshot(root), () => {});
  expect(reopened.authenticate(grant.credential).principalId).toBe(grant.principalId);
});
test("migration witness absence, corruption and interrupted activation never fall back to legacy grants", () => {
  for (const fault of [
    "missing-witness",
    "corrupt-witness",
    "witness-only",
    "missing-activation",
    "missing-schema",
  ]) {
    const root = home(),
      store = new PairingSnapshot(root);
    store.close();
    const file = path.join(root, "client-pairings.v1.sqlite"),
      witness = file + ".activated";
    if (fault === "missing-witness") unlinkSync(witness);
    else if (fault === "corrupt-witness") writeFileSync(witness, "invalid");
    else if (fault === "witness-only") unlinkSync(file);
    else
      pairingTestSql(
        root,
        fault === "missing-activation" ? "DELETE FROM activation" : "DROP TABLE authority",
      );
    expect(() => new PairingSnapshot(root), fault).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  }
});
test("a rollback preserves future permissions while granting only permissions it understands", () => {
  const root = home(),
    store = new PairingSnapshot(root),
    owner = new RemoteAccess(store, () => {}),
    grant = enrollTest(owner, owner.approve({ permissions: OWNER_PERMISSIONS }).code);
  store.close();
  pairingTestSql(
    root,
    `UPDATE authority
       SET snapshot = json_set(
         snapshot,
         '$.owners[0].permissions[#]',
         'future.manage'
       )
     WHERE id = 1`,
  );

  const rolledBackStore = new PairingSnapshot(root),
    rolledBackOwner = new RemoteAccess(rolledBackStore, () => {});
  expect(rolledBackOwner.authenticate(grant.credential).permissions).toEqual(OWNER_PERMISSIONS);
  expect(rolledBackOwner.list()[0]?.permissions).toEqual(OWNER_PERMISSIONS);

  rolledBackOwner.setWakeEnabled(grant.principalId, true);
  expect(rolledBackStore.read().owners[0]?.permissions).toContain("future.manage");
});
test("live SQLite authority uses DELETE journaling and EXTRA synchronization", () => {
  const store = new PairingSnapshot(home());
  const database = (
    store as unknown as { database: { prepare(sql: string): { get(): Record<string, unknown> } } }
  ).database;
  expect(database.prepare("PRAGMA journal_mode").get().journal_mode).toBe("delete");
  expect(database.prepare("PRAGMA synchronous").get().synchronous).toBe(3);
});
test("transient lock contention denies the call but recovers without a restart; corruption still latches", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const root = home();
  const store = new PairingSnapshot(root, { busyTimeoutMs: 20 }),
    owner = new RemoteAccess(store, () => {});
  const grant = enrollTest(owner, owner.approve({ permissions: OWNER_PERMISSIONS }).code);
  const locker = new DatabaseSync(path.join(root, "client-pairings.v1.sqlite"));
  locker.exec("BEGIN EXCLUSIVE");
  const started = Date.now();
  expect(() => store.read()).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  expect(() => owner.authenticate(grant.credential)).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  expect(() => owner.revoke(grant.principalId)).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  // Three denied calls under an exclusive lock; Windows measured ~2.0 s, so bound it well below the 5 s busy default.
  expect(Date.now() - started).toBeLessThan(4000);
  locker.exec("ROLLBACK");
  locker.close();
  expect(owner.authenticate(grant.credential).principalId).toBe(grant.principalId);
  expect(store.count()).toBe(1);
  owner.revoke(grant.principalId);
  expect(() => owner.authenticate(grant.credential)).toThrow();
});
test("a full disk denies the write but the store recovers without a restart", () => {
  const root = home();
  const store = new PairingSnapshot(root),
    owner = new RemoteAccess(store, () => {});
  const grant = enrollTest(owner, owner.approve({ permissions: OWNER_PERMISSIONS }).code);
  const database = (
    store as unknown as {
      database: {
        exec(sql: string): void;
        prepare(sql: string): { get(): { page_count: number } };
      };
    }
  ).database;
  // A real SQLITE_FULL: the database may not grow past its current size.
  database.exec(`PRAGMA max_page_count=${database.prepare("PRAGMA page_count").get().page_count}`);
  expect(() =>
    store.transaction(
      (_state, metadata) => {
        metadata.run("CREATE TABLE filler(bytes BLOB)");
        metadata.run("INSERT INTO filler VALUES(zeroblob(1000000))");
      },
      { keepsAccess: true },
    ),
  ).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  // Nothing was published, and the committed authority is still readable.
  expect(owner.authenticate(grant.credential).principalId).toBe(grant.principalId);
  database.exec("PRAGMA max_page_count=1000000");
  owner.revoke(grant.principalId);
  expect(() => owner.authenticate(grant.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
});
test("a read failure that is not contention remains repair-required for the process", () => {
  const root = home();
  const store = new PairingSnapshot(root);
  pairingTestSql(root, "UPDATE authority SET snapshot='{'");
  expect(() => store.read()).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  pairingTestSql(root, "UPDATE authority SET snapshot='{}'");
  expect(() => store.read()).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
});

test("the saved-device limit follows the verified plan and still refuses growth past it", () => {
  const root = home();
  writeFileSync(
    path.join(root, "remote-access.json"),
    JSON.stringify(
      Array.from({ length: 20 }, (_, index) => ({
        id: String(index),
        label: "same",
        hash: "a".repeat(64),
        permissions: OWNER_PERMISSIONS,
        revoked: false,
      })),
    ),
  );
  let limit = 20;
  const store = new PairingSnapshot(root, {}, () => limit);
  const add = (id: string) =>
    store.transaction((state) => {
      state.owners.push({ ...state.owners[0], id });
    });
  expect(() => add("21st")).toThrow("PAIRING_LIMIT_REACHED");
  limit = 30;
  add("21st");
  expect(store.count()).toBe(21);
  // A lapsed plan keeps what is saved and only refuses more.
  limit = 20;
  expect(() => add("22nd")).toThrow("PAIRING_LIMIT_REACHED");
  store.transaction((state) => {
    state.owners[0].revoked = true;
  });
  expect(store.count()).toBe(20);
  store.close();
});
