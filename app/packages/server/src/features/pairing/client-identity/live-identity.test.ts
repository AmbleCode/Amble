import { afterEach, expect, test } from "vitest";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { createSigningIdentity } from "@getpaseo/relay/e2ee";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { resolveLiveClientIdentity } from "./live-identity.js";
import { PairingSnapshot, closeTestSnapshots, verifiedTestIdentity } from "./testing.js";
import type { Family } from "./schema.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
const target = { workspaceId: "workspace", scriptName: "dev" };
function home() {
  const value = createTempDirSync("amble-live-identity-", { cleanup: "manual" });
  homes.push(value);
  return value;
}
function enroll() {
  const store = new PairingSnapshot(home());
  const owners = new RemoteAccess(store, () => {});
  const previews = new PreviewAccess(store, () => {});
  const key = createSigningIdentity();
  const code = owners.approve({ label: "Phone", permissions: OWNER_PERMISSIONS }).code;
  const owner = owners.enroll(code, verifiedTestIdentity(code, "owner.enroll", key));
  const previewCode = previews.approve("Phone", target);
  const preview = previews.enroll(
    previewCode,
    verifiedTestIdentity(previewCode, "preview.enroll", key),
  );
  return { store, owners, previews, owner, preview, key };
}
afterEach(() => {
  closeTestSnapshots();
  for (const directory of homes.splice(0)) removeTempDirSync(directory);
});

test("one proven installation deduplicates independent owner and app grants", () => {
  const { store, owners, previews, owner, preview } = enroll();
  const before = store.read();
  expect(resolveLiveClientIdentity(before, "owner", owner.principalId)).toBe(
    resolveLiveClientIdentity(before, "preview", preview.id),
  );
  expect(store.read()).toEqual(before);
  expect(owners.authenticate(owner.credential).permissions).toEqual(OWNER_PERMISSIONS);
  expect(() => owners.authenticate(preview.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  expect(() => previews.authenticate(owner.credential, target)).toThrow("PREVIEW_ACCESS_DENIED");
});

test("same display label and target cannot merge two installations", () => {
  const { store, previews, preview } = enroll();
  const code = previews.approve("Phone", target);
  const other = previews.enroll(code, verifiedTestIdentity(code, "preview.enroll"));
  expect(resolveLiveClientIdentity(store.read(), "preview", other.id)).not.toBe(
    resolveLiveClientIdentity(store.read(), "preview", preview.id),
  );
});

test("revoked grant cannot borrow its still-authorized sibling installation identity", () => {
  const { store, owners, owner, preview, key } = enroll();
  owners.revoke(owner.principalId);
  expect(() => resolveLiveClientIdentity(store.read(), "owner", owner.principalId)).toThrow(
    "PAIRING_IDENTITY_DENIED",
  );
  expect(resolveLiveClientIdentity(store.read(), "preview", preview.id)).toBe(
    `key:${key.publicKey}`,
  );
});

test("unknown and cross-family identifiers never become accounting authority", () => {
  const { store, owner, preview, key } = enroll();
  for (const [family, id] of [
    ["owner", preview.id],
    ["preview", owner.principalId],
    ["owner", "owner"],
    ["preview", `key:${key.publicKey}`],
    ["preview", `remote:${owner.principalId}`],
    ["preview", ""],
    ["bogus", preview.id],
  ]) {
    expect(() => resolveLiveClientIdentity(store.read(), family as Family, id!)).toThrow(
      "PAIRING_IDENTITY_DENIED",
    );
  }
});

test("legacy same-ID grants remain distinct until channel-bound proof links them", () => {
  const directory = home();
  const common = { id: "legacy", label: "Phone", revoked: false, hash: "a".repeat(64) };
  writeFileSync(
    path.join(directory, "remote-access.json"),
    JSON.stringify([{ ...common, permissions: OWNER_PERMISSIONS }]),
  );
  writeFileSync(
    path.join(directory, "client-preview-access.json"),
    JSON.stringify([{ ...common, target }]),
  );
  const store = new PairingSnapshot(directory);
  const before = store.read();
  expect(resolveLiveClientIdentity(before, "owner", "legacy")).not.toBe(
    resolveLiveClientIdentity(before, "preview", "legacy"),
  );
  expect(store.read()).toEqual(before);
  const key = createSigningIdentity();
  // The trusted snapshot writer is exercised here; the existing proof suites own
  // the credential/challenge exchange required before production calls link().
  store.link("owner", "legacy", key.publicKey);
  store.link("preview", "legacy", key.publicKey);
  const current = store.read();
  expect(resolveLiveClientIdentity(current, "owner", "legacy")).toBe(
    resolveLiveClientIdentity(current, "preview", "legacy"),
  );
  expect(store.count()).toBe(1);
});
