import { afterEach, expect, test } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { DEVELOPER_PERMISSIONS } from "@getpaseo/protocol/developer-access";
import {
  enrollTest,
  PairingSnapshot,
  closeTestSnapshots,
  seedLegacyDeveloper,
} from "../../pairing/client-identity/testing.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { createOwnerNativePreviewAuthority } from "./owner-native-authority.js";

const homes: string[] = [];
const home = () => {
  const value = mkdtempSync(path.join(tmpdir(), "amble-owner-native-"));
  homes.push(value);
  return value;
};
afterEach(() => {
  closeTestSnapshots();
  for (const value of homes.splice(0)) rmSync(value, { recursive: true, force: true });
});

const scope = {
  projectId: "project",
  workspaceId: "workspace",
  targetId: "target",
  grant: "control" as const,
};
const viewScope = { ...scope, grant: "view" as const };

/**
 * A stored Developer record, the family F5 is about. The role is retired (ADR-0146), so it is
 * read as a Viewer: explicit grants are its whole authority.
 */
function pairedDeveloper(store: PairingSnapshot) {
  const { principalId } = seedLegacyDeveloper(store, { projectIds: ["project"] });
  const access = new RemoteAccess(store, () => {});
  return { access, principalId };
}

test("a retired Developer record is admitted only by an explicit grant", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  // No grant yet: workspace.read + workspace.write + project membership is not
  // authority. This is the F5 rule.
  expect(authority.allows(principalId, scope)).toBe(false);
  authority.assign(principalId, [scope]);
  expect(authority.allows(principalId, scope)).toBe(true);
  expect(authority.list(principalId)).toEqual([scope]);
});

test("an Owner is admitted without a grant until the pairing is revoked", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    access = new RemoteAccess(store, () => {});
  const code = access.approve({ permissions: OWNER_PERMISSIONS }).code;
  const principalId = enrollTest(access, code).principalId;
  expect(authority.allows(principalId, scope)).toBe(true);
  expect(authority.allows(principalId, viewScope)).toBe(true);
  store.transaction((state) => {
    state.owners.find((entry) => entry.id === principalId)!.revoked = true;
  });
  expect(authority.allows(principalId, scope)).toBe(false);
  expect(authority.allows("unknown", scope)).toBe(false);
});

test("nothing short of a full Owner record gets automatic access", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    access = new RemoteAccess(store, () => {});
  const code = access.approve({ permissions: OWNER_PERMISSIONS }).code;
  const principalId = enrollTest(access, code).principalId;
  const change = (apply: (record: ReturnType<typeof store.read>["owners"][number]) => void) =>
    store.transaction((state) => {
      const record = state.owners.find((entry) => entry.id === principalId)!;
      Object.assign(record, { permissions: [...OWNER_PERMISSIONS] });
      delete record.viewer;
      delete record.projectIds;
      apply(record);
    });
  change((record) => (record.viewer = true));
  expect(authority.allows(principalId, scope)).toBe(false);
  change((record) => (record.projectIds = ["project"]));
  expect(authority.allows(principalId, scope)).toBe(false);
  change((record) => (record.permissions = ["workspace.read", "workspace.write", "daemon.read"]));
  expect(authority.allows(principalId, scope)).toBe(false);
});

test("a view grant never authorizes control and a control grant authorizes view", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  authority.assign(principalId, [viewScope]);
  expect(authority.allows(principalId, viewScope)).toBe(true);
  expect(authority.allows(principalId, scope)).toBe(false);
  authority.assign(principalId, [scope]);
  expect(authority.allows(principalId, viewScope)).toBe(true);
  expect(authority.allows(principalId, scope)).toBe(true);
});

test("a grant is bound to its exact project, workspace and native target", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  authority.assign(principalId, [scope]);
  expect(authority.allows(principalId, { ...scope, projectId: "other" })).toBe(false);
  expect(authority.allows(principalId, { ...scope, workspaceId: "other" })).toBe(false);
  expect(authority.allows(principalId, { ...scope, targetId: "other" })).toBe(false);
});

test("a grant held by one pairing is never visible to another", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    first = pairedDeveloper(store),
    second = pairedDeveloper(store);
  authority.assign(first.principalId, [scope]);
  expect(authority.allows(first.principalId, scope)).toBe(true);
  expect(authority.allows(second.principalId, scope)).toBe(false);
});

test("a converted Developer grant cannot reach a project it was not given", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  authority.assign(principalId, [scope]);
  expect(authority.allows(principalId, { ...scope, projectId: "elsewhere" })).toBe(false);
  // The converted Viewer carries no project membership; its explicit grant is its whole scope.
  expect(store.read().owners.find((p) => p.id === principalId)).toMatchObject({ viewer: true });
});

test("a grant does not restore workspace authority the pairing does not hold", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store);
  const principalId = "reduced";
  store.transaction((state) => {
    state.owners.push({
      id: principalId,
      label: "reduced",
      hash: "b".repeat(64),
      permissions: ["workspace.read"],
      revoked: false,
      nativePreviewGrants: [scope],
    });
  });
  expect(authority.allows(principalId, scope)).toBe(false);
  store.transaction((state) => {
    const principal = state.owners.find((p) => p.id === principalId)!;
    principal.permissions = [...DEVELOPER_PERMISSIONS];
  });
  expect(authority.allows(principalId, scope)).toBe(true);
});

test("revoking the pairing drops native preview with it", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { access, principalId } = pairedDeveloper(store);
  authority.assign(principalId, [scope]);
  expect(authority.allows(principalId, scope)).toBe(true);
  access.revoke(principalId);
  expect(authority.allows(principalId, scope)).toBe(false);
});

test("a converted Viewer holds only its explicit grants and nothing wider", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  authority.assign(principalId, [viewScope]);
  expect(authority.allows(principalId, viewScope)).toBe(true);
  // Never widened: the view grant does not become control, and another target is denied.
  expect(authority.allows(principalId, scope)).toBe(false);
  expect(authority.allows(principalId, { ...viewScope, targetId: "other" })).toBe(false);
  expect(authority.allows(principalId, { ...viewScope, projectId: "other-project" })).toBe(false);
});

test("revoke and an empty assignment withdraw the capability without unpairing", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  authority.assign(principalId, [scope, viewScope]);
  authority.revoke(principalId);
  expect(authority.allows(principalId, scope)).toBe(false);
  expect(store.read().owners.find((p) => p.id === principalId)?.revoked).toBe(false);
  authority.assign(principalId, [viewScope]);
  expect(authority.allows(principalId, viewScope)).toBe(true);
  authority.assign(principalId, []);
  expect(authority.allows(principalId, viewScope)).toBe(false);
  expect(authority.list(principalId)).toEqual([]);
});

test("assignment replaces rather than merges, so a removed grant cannot come back", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  authority.assign(principalId, [scope, viewScope]);
  authority.assign(principalId, [scope]);
  expect(authority.list(principalId)).toHaveLength(1);
  expect(authority.allows(principalId, scope)).toBe(true);
});

test("an unknown or revoked pairing cannot be granted and cannot deny the store", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  expect(() => authority.assign("missing", [scope])).toThrow("OWNER_CREDENTIAL_DENIED");
  expect(() => authority.revoke("missing")).toThrow("OWNER_CREDENTIAL_DENIED");
  expect(authority.allows("missing", scope)).toBe(false);
  expect(store.read().owners).toHaveLength(1);
  // A rejected assignment must not block the store: the next read still works.
  expect(authority.allows(principalId, scope)).toBe(false);
  authority.assign(principalId, [scope]);
  expect(authority.allows(principalId, scope)).toBe(true);
});

test("a malformed or unknown-field grant is refused without touching the live record", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  authority.assign(principalId, [scope]);
  expect(() => authority.assign(principalId, [{ ...scope, grant: "owner" }] as never)).toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(() => authority.assign(principalId, [{ ...scope, extra: "x" }] as never)).toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(() =>
    authority.assign(principalId, [{ projectId: "p", targetId: "t", grant: "view" }] as never),
  ).toThrow("PREVIEW_ACCESS_DENIED");
  expect(authority.allows(principalId, scope)).toBe(true);
  expect(authority.allows(principalId, { ...scope, grant: "nope" } as never)).toBe(false);
});

test("grants naming the same target collapse to the strongest level", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  authority.assign(principalId, [viewScope, scope]);
  // The union of what was requested, and nothing more.
  expect(authority.list(principalId)).toEqual([scope]);
  expect(authority.allows(principalId, scope)).toBe(true);
  authority.assign(principalId, [scope, viewScope]);
  expect(authority.list(principalId)).toEqual([scope]);
});

test("an over-long grant list is refused without blocking the pairing store", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store),
    { principalId } = pairedDeveloper(store);
  expect(() =>
    authority.assign(
      principalId,
      Array.from({ length: 17 }, (_unused, index) => ({ ...scope, targetId: `t${index}` })),
    ),
  ).toThrow("PREVIEW_ACCESS_DENIED");
  expect(authority.list(principalId)).toEqual([]);
  expect(authority.allows(principalId, scope)).toBe(false);
  // A refused request must leave the store usable, not latched into repair.
  authority.assign(principalId, [scope]);
  expect(authority.allows(principalId, scope)).toBe(true);
});

test("a grant survives a restart and a pairing written before the field exists denies", () => {
  const root = home();
  const first = new PairingSnapshot(root),
    { principalId } = pairedDeveloper(first);
  createOwnerNativePreviewAuthority(first).assign(principalId, [scope]);
  first.close();

  const reopened = new PairingSnapshot(root);
  expect(createOwnerNativePreviewAuthority(reopened).allows(principalId, scope)).toBe(true);
  reopened.transaction((state) => {
    delete state.owners.find((entry) => entry.id === principalId)!.nativePreviewGrants;
  });
  expect(createOwnerNativePreviewAuthority(reopened).allows(principalId, scope)).toBe(false);
});

test("an unreadable store denies on the frame path and fails loudly on the owner path", () => {
  const store = new PairingSnapshot(home()),
    authority = createOwnerNativePreviewAuthority(store);
  store.close();
  // The frame path must never throw into the channel: it denies.
  expect(authority.allows("any", scope)).toBe(false);
  // The owner path reports the store fault rather than claiming "no grants".
  expect(() => authority.list("any")).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
  expect(() => authority.assign("any", [scope])).toThrow("PAIRING_STORAGE_REPAIR_REQUIRED");
});
