import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createOwnerAccountAuthorizer } from "../../remote-routes/remote-access/owner-account.js";
import { createAccountHostBinding } from "./runtime.js";
import { AccountAccessStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const OLD = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
const NEW = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const roots: string[] = [];
const bindings: Array<ReturnType<typeof createAccountHostBinding>> = [];
afterEach(() => {
  for (const binding of bindings.splice(0)) binding.close();
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

function home() {
  const root = createTempDirSync("amble-owner-clear-", { cleanup: "manual" });
  roots.push(root);
  return root;
}
/** A real write failure: the saved file's name is taken by a directory. */
function breakWrites(root: string) {
  const file = path.join(root, "account-access.json");
  rmSync(file, { force: true });
  mkdirSync(file);
}
/** Account sign-in from another device that is still signed in to `OLD`. */
function enrollsAsOldOwner(store: AccountAccessStore) {
  const authorize = createOwnerAccountAuthorizer({
    ownerAccountId: () => store.ownerAccountId(),
    verify: async () => ({ userId: OLD, sessionId: "00000000-0000-4000-8000-000000000001" }),
  });
  return authorize("account-token", new AbortController().signal);
}

test("signing out clears the owner even when the cleared link cannot be written", async () => {
  const root = home();
  const store = new AccountAccessStore(root, "host");
  store.bindOwner(OLD);
  breakWrites(root);
  expect(() => store.bindOwner(null)).toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  expect(store.ownerAccountId()).toBeNull();
  await expect(enrollsAsOldOwner(store)).rejects.toThrow("OWNER_ACCOUNT_DENIED");
});

test("a failed startup clear leaves no owner although the old one is still saved", async () => {
  const root = home();
  new AccountAccessStore(root, "host").bindOwner(OLD);
  const restarted = new AccountAccessStore(root, "host");
  expect(restarted.ownerAccountId()).toBe(OLD);
  breakWrites(root);
  const report = vi.fn();
  bindings.push(
    createAccountHostBinding({
      hostId: "host",
      daemonPublicKeyB64: Buffer.alloc(32, 7).toString("base64"),
      store: restarted,
      verifyProof: null,
      report,
    }),
  );
  expect(restarted.ownerAccountId()).toBeNull();
  await expect(enrollsAsOldOwner(restarted)).rejects.toThrow("OWNER_ACCOUNT_DENIED");
  expect(report).toHaveBeenCalledWith("ACCOUNT_STORAGE_UNAVAILABLE");
});

test("a new owner whose write fails leaves the previous value", () => {
  const root = home();
  const store = new AccountAccessStore(root, "host");
  store.bindOwner(OLD);
  breakWrites(root);
  expect(() => store.bindOwner(NEW)).toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  expect(store.ownerAccountId()).toBe(OLD);
  expect(() => store.bindOwner(null)).toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  expect(() => store.bindOwner(OLD)).toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  expect(store.ownerAccountId()).toBeNull();
});
