import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  closeTestSnapshots,
  enrollTest,
  PairingSnapshot,
  verifiedTestIdentity,
} from "../../pairing/client-identity/testing.js";
import { createSigningIdentity } from "@getpaseo/relay/e2ee";
import { TIER_LIMITS } from "../../account-billing/entitlements/tier-limits.js";
import { PreviewAccess } from "./access.js";

const TARGET = { workspaceId: "workspace-a", scriptName: "web" };
const OTHER_TARGET = { workspaceId: "workspace-b", scriptName: "web" };
const ACCOUNT = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const OTHER_ACCOUNT = "9b2f0c6a-1f3d-4a2e-8f7c-2b1d4e5a6c7b";
const APP_ID = "00000000-0000-4000-8000-0000000000a1";
const OTHER_APP_ID = "00000000-0000-4000-8000-0000000000a2";
const KEY = "A".repeat(43) + "=";
const homes: string[] = [];

afterEach(async () => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true });
});

async function fixture(options?: {
  pairedDevices?: number;
  live?: (accountId: string, appId: string) => boolean;
}) {
  const home = await mkdtemp(path.join(tmpdir(), "amble-account-grants-"));
  homes.push(home);
  const onRevoke = vi.fn();
  let live = options?.live ?? (() => true);
  const access = new PreviewAccess(
    new PairingSnapshot(home),
    onRevoke,
    options?.pairedDevices
      ? () => ({ ...TIER_LIMITS.free, pairedDevices: options.pairedDevices! })
      : undefined,
    { stillAuthorized: (accountId, appId) => live(accountId, appId) },
  );
  return {
    home,
    access,
    onRevoke,
    setLive: (next: (accountId: string, appId: string) => boolean) => {
      live = next;
    },
  };
}

const apps = (appId = APP_ID) => [
  { appId, workspaceId: TARGET.workspaceId, scriptName: TARGET.scriptName },
];

test("an account-restored link refresh accepts only its live bound identity and never infers download scope", async () => {
  const f = await fixture(),
    identity = createSigningIdentity();
  const [grant] = f.access.grantAccountGrants({
    accountId: ACCOUNT,
    publicKey: identity.publicKey,
    apps: apps(),
  });
  const device = f.access.authenticate(grant!.credential);
  expect(
    f.access.link(
      grant!.credential,
      verifiedTestIdentity(grant!.credential, "preview.link", identity),
    ),
  ).toEqual({ linked: true });
  expect(f.access.allowsBuildDownloads(device.id, TARGET)).toBe(false);
  expect(f.access.list()).toEqual([]);
  expect(() =>
    f.access.link(grant!.credential, verifiedTestIdentity(grant!.credential, "preview.link")),
  ).toThrow("PAIRING_IDENTITY_DENIED");
  f.setLive(() => false);
  expect(() =>
    f.access.link(
      grant!.credential,
      verifiedTestIdentity(grant!.credential, "preview.link", identity),
    ),
  ).toThrow("PREVIEW_ACCESS_DENIED");
});

test("minted account grants authenticate as attach-only devices and follow the live decision", async () => {
  const f = await fixture();
  const [granted] = f.access.grantAccountGrants({
    accountId: ACCOUNT,
    publicKey: KEY,
    apps: apps(),
  });
  const device = f.access.authenticate(granted!.credential);
  expect(device).toMatchObject({
    target: TARGET,
    launchPolicy: "attach-only",
    accountRestored: true,
  });
  expect(f.access.allows(device.id, TARGET)).toBe(true);
  expect(f.access.allows(device.id, OTHER_TARGET)).toBe(false);
  expect(f.access.list()).toHaveLength(0);
  f.setLive(() => false);
  expect(f.access.allows(device.id, TARGET)).toBe(false);
  expect(() => f.access.authenticate(granted!.credential)).toThrow("PREVIEW_ACCESS_DENIED");
  f.access.pruneAccountGrants();
  expect(f.onRevoke).toHaveBeenCalledWith(device.id);
});

test("a repeat restore rotates the credential without consuming capacity", async () => {
  const f = await fixture({ pairedDevices: 1 });
  const first = f.access.grantAccountGrants({
    accountId: ACCOUNT,
    publicKey: KEY,
    apps: apps(),
  })[0]!;
  const second = f.access.grantAccountGrants({
    accountId: ACCOUNT,
    publicKey: KEY,
    apps: apps(),
  })[0]!;
  expect(second.appId).toBe(first.appId);
  expect(second.credential).not.toBe(first.credential);
  expect(() => f.access.authenticate(first.credential)).toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.access.authenticate(second.credential).launchPolicy).toBe("attach-only");
});

test("account grants respect paired-device capacity", async () => {
  const f = await fixture({ pairedDevices: 1 });
  f.access.grantAccountGrants({ accountId: ACCOUNT, publicKey: KEY, apps: apps() });
  expect(() =>
    f.access.grantAccountGrants({
      accountId: ACCOUNT,
      publicKey: KEY,
      apps: apps(OTHER_APP_ID),
    }),
  ).toThrow("PAIRING_LIMIT_REACHED");
});

test("the same client key restoring another account retires the previous account's grants", async () => {
  const f = await fixture();
  const first = f.access.grantAccountGrants({
    accountId: ACCOUNT,
    publicKey: KEY,
    apps: apps(),
  })[0]!;
  const deviceId = f.access.authenticate(first.credential).id;
  const second = f.access.grantAccountGrants({
    accountId: OTHER_ACCOUNT,
    publicKey: KEY,
    apps: apps(),
  })[0]!;
  expect(f.onRevoke).toHaveBeenCalledWith(deviceId);
  expect(() => f.access.authenticate(first.credential)).toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.access.authenticate(second.credential).target).toEqual(TARGET);
});

test("revoking the original grant retires the account grants derived from it", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-account-cascade-"));
  homes.push(home);
  const onRevoke = vi.fn();
  const state = { originalId: "" };
  let access!: PreviewAccess;
  access = new PreviewAccess(new PairingSnapshot(home), onRevoke, undefined, {
    stillAuthorized: (_accountId, appId) =>
      appId === APP_ID && access.allows(state.originalId, TARGET),
  });
  const original = enrollTest(access, access.approve("App user phone", TARGET));
  state.originalId = original.id;
  const [granted] = access.grantAccountGrants({ accountId: ACCOUNT, publicKey: KEY, apps: apps() });
  const derivedId = access.authenticate(granted!.credential).id;
  expect(access.allows(derivedId, TARGET)).toBe(true);
  access.revoke(original.id);
  expect(onRevoke).toHaveBeenCalledWith(derivedId);
  expect(() => access.authenticate(granted!.credential)).toThrow("PREVIEW_ACCESS_DENIED");
});

test("account grants are not persisted across PreviewAccess instances", async () => {
  const f = await fixture();
  const [granted] = f.access.grantAccountGrants({
    accountId: ACCOUNT,
    publicKey: KEY,
    apps: apps(),
  });
  const restarted = new PreviewAccess(new PairingSnapshot(f.home), () => {}, undefined, {
    stillAuthorized: () => true,
  });
  expect(() => restarted.authenticate(granted!.credential)).toThrow("PREVIEW_ACCESS_DENIED");
});

test("malformed grant inputs fail closed", async () => {
  const f = await fixture();
  expect(() =>
    f.access.grantAccountGrants({ accountId: ACCOUNT, publicKey: "not-a-key", apps: apps() }),
  ).toThrow();
  expect(() =>
    f.access.grantAccountGrants({
      accountId: ACCOUNT,
      publicKey: KEY,
      apps: [apps()[0]!, apps()[0]!],
    }),
  ).toThrow("ACCOUNT_APP_ID_INVALID");
  const plain = new PreviewAccess(new PairingSnapshot(f.home), () => {});
  expect(() =>
    plain.grantAccountGrants({ accountId: ACCOUNT, publicKey: KEY, apps: apps() }),
  ).toThrow("PREVIEW_ACCESS_DENIED");
});
