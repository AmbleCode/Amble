import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  AccountAccessStore,
  createAccountSessionAuthorizer,
  type AccountAccessPolicy,
} from "./index.js";

const TOKEN = "account-token-abcdefghijklmnopqrstuvwxyz";
const homes: string[] = [];
afterEach(async () => {
  for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true });
});

async function fixture() {
  const parent = await realpath(tmpdir());
  const home = await mkdtemp(path.join(parent, "amble-account-session-"));
  homes.push(home);
  const targetA = { workspaceId: "workspace-a", scriptName: "web" };
  const targetB = { workspaceId: "workspace-b", scriptName: "web" };
  let originalGrantActive = true;
  const allows: AccountAccessPolicy["allowsTesterGrant"] = (grantId, target) =>
    originalGrantActive &&
    grantId === "original" &&
    target.workspaceId === targetA.workspaceId &&
    target.scriptName === targetA.scriptName;
  const store = new AccountAccessStore(home, "host-a");
  const [appA, appB] = store.syncApps([targetA, targetB]);
  const storeFile = path.join(home, "account-access.json");
  const authorizerFor = (userId: string) => {
    const session = { userId, sessionId: randomUUID() };
    const verify = vi.fn(async (_token: string, _signal: AbortSignal) => session);
    const authorizer = createAccountSessionAuthorizer({
      store,
      verify,
      allowsTesterGrant: allows,
    });
    return { authorizer, session, verify };
  };
  return {
    store,
    storeFile,
    appA,
    appB,
    allows,
    authorizerFor,
    revoke: () => {
      originalGrantActive = false;
    },
  };
}

test("an owner session admits as owner for this host and never persists the token", async () => {
  const f = await fixture();
  const owner = randomUUID();
  f.store.bindOwner(owner);
  const { authorizer, session, verify } = f.authorizerFor(owner);
  const signal = new AbortController().signal;
  const before = await readFile(f.storeFile, "utf8");
  await expect(authorizer(TOKEN, signal)).resolves.toEqual({
    role: "owner",
    hostId: "host-a",
    accountId: owner,
    sessionId: session.sessionId,
    apps: [f.appA, f.appB],
  });
  expect(verify).toHaveBeenCalledTimes(1);
  expect(verify).toHaveBeenCalledWith(TOKEN, signal);
  const after = await readFile(f.storeFile, "utf8");
  expect(after).toBe(before);
  expect(after).not.toContain(TOKEN);
});

test("an app user admits only for the apps with a matching live original grant", async () => {
  const f = await fixture();
  const user = randomUUID();
  f.store.associateTester(
    { accountId: user, appId: f.appA.appId, deviceGrantId: "original" },
    f.allows,
  );
  const { authorizer, session } = f.authorizerFor(user);
  await expect(authorizer(TOKEN, new AbortController().signal)).resolves.toEqual({
    role: "tester",
    hostId: "host-a",
    accountId: user,
    sessionId: session.sessionId,
    apps: [f.appA],
  });
});

test("an unknown or mismatched account is denied", async () => {
  const f = await fixture();
  f.store.bindOwner(randomUUID());
  const { authorizer } = f.authorizerFor(randomUUID());
  await expect(authorizer(TOKEN, new AbortController().signal)).rejects.toThrow(
    "ACCOUNT_ACCESS_DENIED",
  );
});

test("revocation removes the app and empty access fails closed on every call", async () => {
  const f = await fixture();
  const user = randomUUID();
  f.store.associateTester(
    { accountId: user, appId: f.appA.appId, deviceGrantId: "original" },
    f.allows,
  );
  const { authorizer, session } = f.authorizerFor(user);
  await expect(authorizer(TOKEN, new AbortController().signal)).resolves.toMatchObject({
    role: "tester",
    sessionId: session.sessionId,
    apps: [f.appA],
  });
  f.revoke();
  await expect(authorizer(TOKEN, new AbortController().signal)).rejects.toThrow(
    "ACCOUNT_ACCESS_DENIED",
  );
});

test("a changed app identity cannot inherit the old grant", async () => {
  const f = await fixture();
  const user = randomUUID();
  f.store.associateTester(
    { accountId: user, appId: f.appA.appId, deviceGrantId: "original" },
    f.allows,
  );
  f.store.syncApps([]);
  const [replacement] = f.store.syncApps([{ workspaceId: "workspace-a", scriptName: "web" }]);
  expect(replacement.appId).not.toBe(f.appA.appId);
  const { authorizer } = f.authorizerFor(user);
  await expect(authorizer(TOKEN, new AbortController().signal)).rejects.toThrow(
    "ACCOUNT_ACCESS_DENIED",
  );
});

test("the seam never writes, creates grants or forwards the token to storage", async () => {
  const userId = randomUUID();
  const sessionId = randomUUID();
  const resolve = vi.fn(
    (_accountId: string, _allows: AccountAccessPolicy["allowsTesterGrant"]) => ({
      role: "owner" as const,
      hostId: "host-a",
      apps: [],
    }),
  );
  const writes = { bindOwner: vi.fn(), associateTester: vi.fn() };
  const store = { resolve, ...writes };
  const verify = vi.fn(async (_token: string, _signal: AbortSignal) => ({ userId, sessionId }));
  const allows: AccountAccessPolicy["allowsTesterGrant"] = () => true;
  const authorizer = createAccountSessionAuthorizer({ store, verify, allowsTesterGrant: allows });
  await expect(authorizer(TOKEN, new AbortController().signal)).resolves.toMatchObject({
    role: "owner",
    accountId: userId,
    sessionId,
  });
  expect(writes.bindOwner).not.toHaveBeenCalled();
  expect(writes.associateTester).not.toHaveBeenCalled();
  expect(resolve).toHaveBeenCalledTimes(1);
  expect(resolve).toHaveBeenCalledWith(userId, allows);
  expect(JSON.stringify(resolve.mock.calls)).not.toContain(TOKEN);
});

test("unconfigured, unverified and malformed sessions deny with bounded codes", async () => {
  const f = await fixture();
  const owner = randomUUID();
  f.store.bindOwner(owner);
  const signal = () => new AbortController().signal;

  const setup = createAccountSessionAuthorizer({
    store: null,
    verify: null,
    allowsTesterGrant: f.allows,
  });
  await expect(setup(TOKEN, signal())).rejects.toThrow("ACCOUNT_ACCESS_SETUP_REQUIRED");

  const failing = createAccountSessionAuthorizer({
    store: f.store,
    verify: vi.fn(async () => {
      throw new Error("service down");
    }),
    allowsTesterGrant: f.allows,
  });
  await expect(failing(TOKEN, signal())).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");

  const resolve = vi.fn((accountId: string, allows: AccountAccessPolicy["allowsTesterGrant"]) =>
    f.store.resolve(accountId, allows),
  );
  const malformed = createAccountSessionAuthorizer({
    store: { resolve },
    verify: vi.fn(async () => ({ userId: "not-a-uuid", sessionId: randomUUID() })),
    allowsTesterGrant: f.allows,
  });
  await expect(malformed(TOKEN, signal())).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");

  const emptyUser = createAccountSessionAuthorizer({
    store: { resolve },
    verify: vi.fn(async () => ({ userId: "", sessionId: randomUUID() })),
    allowsTesterGrant: f.allows,
  });
  await expect(emptyUser(TOKEN, signal())).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(resolve).not.toHaveBeenCalled();

  const blankToken = f.authorizerFor(owner);
  await expect(blankToken.authorizer("", signal())).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(blankToken.verify).not.toHaveBeenCalled();

  const aborted = new AbortController();
  aborted.abort();
  const cancelled = f.authorizerFor(owner);
  await expect(cancelled.authorizer(TOKEN, aborted.signal)).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  expect(cancelled.verify).not.toHaveBeenCalled();
});
