import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { closeTestSnapshots, enrollTest, PairingSnapshot } from "../client-identity/testing.js";
import { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import {
  AccountAccessStore,
  createAppUserAdmission,
  type AccountAccessPolicy,
  type AppUserAdmission,
} from "./index.js";

const TOKEN = "account-token-abcdefghijklmnopqrstuvwxyz";
const OWNER_ID = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
const USER_ID = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const OTHER_ID = "9b2f0c6a-1f3d-4a2e-8f7c-2b1d4e5a6c7b";
const SESSION_ID = "00000000-0000-4000-8000-000000000001";
const TARGET = { workspaceId: "workspace-a", scriptName: "web" };
const OTHER_TARGET = { workspaceId: "workspace-b", scriptName: "web" };
const homes: string[] = [];

afterEach(() => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function fixture() {
  const home = mkdtempSync(join(tmpdir(), "amble-app-user-"));
  homes.push(home);
  const store = new AccountAccessStore(home, "host-a");
  const preview = new PreviewAccess(new PairingSnapshot(home), () => {});
  const allows: AccountAccessPolicy["allowsTesterGrant"] = (grantId, target) =>
    preview.allows(grantId, target);
  return { home, store, preview, allows };
}

function composed(f: ReturnType<typeof fixture>, current: () => string) {
  const syncApps = vi.fn();
  return {
    syncApps,
    admission: createAppUserAdmission({
      store: f.store,
      verify: vi.fn(async (_token: string, signal: AbortSignal) => {
        if (signal.aborted) throw new Error("aborted");
        return { userId: current(), sessionId: SESSION_ID };
      }),
      allowsTesterGrant: f.allows,
      syncApps,
    }),
  };
}

const associate = (admission: AppUserAdmission, deviceGrantId: string, target = TARGET) =>
  admission.associate({
    accessToken: TOKEN,
    signal: new AbortController().signal,
    deviceGrantId,
    target,
  });

const restore = (admission: AppUserAdmission) =>
  admission.restore({ accessToken: TOKEN, signal: new AbortController().signal });

test("account access without a store or verifier has no app-user admission", () => {
  const f = fixture();
  const verify = vi.fn(async () => ({ userId: USER_ID, sessionId: SESSION_ID }));
  const input = { allowsTesterGrant: f.allows };
  expect(createAppUserAdmission({ ...input, store: null, verify })).toBeNull();
  expect(createAppUserAdmission({ ...input, store: f.store, verify: null })).toBeNull();
});

test("a paired app user associates its live grant with the verified account", async () => {
  const f = fixture();
  f.store.bindOwner(OWNER_ID);
  const [app, other] = f.store.syncApps([TARGET, OTHER_TARGET]);
  const grant = enrollTest(f.preview, f.preview.approve("App user phone", TARGET));
  const { admission, syncApps } = composed(f, () => USER_ID);
  await expect(associate(admission!, grant.id)).resolves.toEqual({ appId: app!.appId });
  expect(syncApps).toHaveBeenCalledTimes(1);
  expect(f.store.resolve(USER_ID, f.allows).apps).toEqual([app]);
  // Repeating sign-in is idempotent.
  await expect(associate(admission!, grant.id)).resolves.toEqual({ appId: app!.appId });
  expect(f.store.resolve(USER_ID, f.allows).apps).toEqual([app]);
  expect(other).toBeTruthy();
});

test("association refuses an unverified session, an unknown target and a dead grant", async () => {
  const f = fixture();
  f.store.syncApps([TARGET]);
  const grant = enrollTest(f.preview, f.preview.approve("App user phone", TARGET));
  const unverified = createAppUserAdmission({
    store: f.store,
    verify: vi.fn(async () => {
      throw new Error("service down");
    }),
    allowsTesterGrant: f.allows,
  });
  await expect(associate(unverified!, grant.id)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  const { admission } = composed(f, () => USER_ID);
  await expect(
    associate(admission!, grant.id, { workspaceId: "missing", scriptName: "web" }),
  ).rejects.toThrow("ACCOUNT_ACCESS_DENIED");
  f.preview.revoke(grant.id);
  await expect(associate(admission!, grant.id)).rejects.toThrow("ACCOUNT_ACCESS_DENIED");
});

test("an existing device grant cannot be rebound to another account", async () => {
  const f = fixture();
  f.store.syncApps([TARGET]);
  const grant = enrollTest(f.preview, f.preview.approve("App user phone", TARGET));
  let current = USER_ID;
  const { admission } = composed(f, () => current);
  await associate(admission!, grant.id);
  current = OTHER_ID;
  await expect(associate(admission!, grant.id)).rejects.toThrow("ACCOUNT_GRANT_ALREADY_BOUND");
  expect(f.store.resolve(USER_ID, f.allows).apps).toHaveLength(1);
  expect(f.store.resolve(OTHER_ID, f.allows).apps).toHaveLength(0);
});

test("restoration resolves exactly the live associated apps and refuses owners", async () => {
  const f = fixture();
  f.store.bindOwner(OWNER_ID);
  const [app, other] = f.store.syncApps([TARGET, OTHER_TARGET]);
  const grant = enrollTest(f.preview, f.preview.approve("App user phone", TARGET));
  let current = USER_ID;
  const { admission } = composed(f, () => current);
  await associate(admission!, grant.id);
  await expect(restore(admission!)).resolves.toEqual({
    accountId: USER_ID,
    apps: [expect.objectContaining({ appId: app!.appId, ...TARGET })],
  });
  // Owner sessions restore through existing owner/developer admission.
  current = OWNER_ID;
  await expect(restore(admission!)).rejects.toThrow("ACCOUNT_ACCESS_DENIED");
  // An account with no surviving grant cannot restore.
  current = OTHER_ID;
  await expect(restore(admission!)).rejects.toThrow("ACCOUNT_ACCESS_DENIED");
  expect(other).toBeTruthy();
});

test("revocation and a recreated target deny restoration and the live recheck", async () => {
  const f = fixture();
  const [app] = f.store.syncApps([TARGET]);
  const grant = enrollTest(f.preview, f.preview.approve("App user phone", TARGET));
  const { admission } = composed(f, () => USER_ID);
  await associate(admission!, grant.id);
  expect(admission!.stillAuthorized(USER_ID, app!.appId)).toBe(true);
  f.preview.revoke(grant.id);
  expect(admission!.stillAuthorized(USER_ID, app!.appId)).toBe(false);
  await expect(restore(admission!)).rejects.toThrow("ACCOUNT_ACCESS_DENIED");

  const changed = fixture();
  const [changedApp] = changed.store.syncApps([TARGET]);
  const changedGrant = enrollTest(
    changed.preview,
    changed.preview.approve("App user phone", TARGET),
  );
  const second = composed(changed, () => USER_ID);
  await associate(second.admission!, changedGrant.id);
  changed.store.syncApps([]);
  const [replacement] = changed.store.syncApps([TARGET]);
  expect(replacement!.appId).not.toBe(changedApp!.appId);
  await expect(restore(second.admission!)).rejects.toThrow("ACCOUNT_ACCESS_DENIED");
});

test("no account token reaches store reads or writes", async () => {
  const f = fixture();
  const [app] = f.store.syncApps([TARGET]);
  const grant = enrollTest(f.preview, f.preview.approve("App user phone", TARGET));
  const associateTester = vi.spyOn(f.store, "associateTester");
  const resolve = vi.spyOn(f.store, "resolve");
  const { admission } = composed(f, () => USER_ID);
  await associate(admission!, grant.id);
  await restore(admission!);
  for (const call of [...associateTester.mock.calls, ...resolve.mock.calls])
    expect(JSON.stringify(call)).not.toContain(TOKEN);
  expect(app).toBeTruthy();
});
