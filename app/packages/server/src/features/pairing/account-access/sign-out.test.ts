import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import type { PairingFaults } from "../client-identity/snapshot.js";
import { PairingSnapshot, closeTestSnapshots, enrollTest } from "../client-identity/testing.js";
import { createAccountHostBinding } from "./runtime.js";
import { AccountAccessStore } from "./store.js";

const ACCOUNT = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
const key = Buffer.alloc(32, 7).toString("base64");
const roots: string[] = [];
const bindings: Array<ReturnType<typeof createAccountHostBinding>> = [];
afterEach(() => {
  for (const binding of bindings.splice(0)) binding.close();
  closeTestSnapshots();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** One host process over a saved home, wired as bootstrap wires it. */
function start(root: string, faults: PairingFaults = {}) {
  const store = new PairingSnapshot(root, faults);
  const owner = new RemoteAccess(store, () => {});
  const binding = createAccountHostBinding({
    hostId: "host",
    daemonPublicKeyB64: key,
    store: new AccountAccessStore(root, "host"),
    verifyProof: async () => {
      throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
    },
    ownerChange: { current: (accountId) => owner.revokeEnrolledAccountOwners(accountId) },
    deviceRemoval: () => store.accountSweepStatus(),
  });
  bindings.push(binding);
  return { store, owner, binding };
}

function hostWithAccountDevice() {
  const root = mkdtempSync(join(tmpdir(), "amble-sign-out-"));
  roots.push(root);
  const host = start(root);
  const enroll = () =>
    enrollTest(host.owner, host.owner.approve({ permissions: OWNER_PERMISSIONS }).code);
  const manual = enroll();
  const device = enroll();
  host.store.transaction((state) => {
    state.owners.find((item) => item.id === device.principalId)!.accountId = ACCOUNT;
  });
  return { root, manual, device };
}

test("signing out after a restart, before the account reconnects, removes its devices", () => {
  const { root, manual, device } = hostWithAccountDevice();
  const host = start(root);
  // Clearing a binding from the earlier run names nothing this run holds.
  host.binding.clear({ challenge: "ab".repeat(32) });
  expect(host.owner.authenticate(device.credential).principalId).toBe(device.principalId);
  expect(host.binding.signOut({})).toMatchObject({ phase: "unbound" });
  expect(() => host.owner.authenticate(device.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  expect(host.owner.authenticate(manual.credential).principalId).toBe(manual.principalId);
});

test("a sign-out removal that cannot be saved stays pending across another restart", () => {
  const { root, device } = hostWithAccountDevice();
  const faults: PairingFaults = {};
  const host = start(root, faults);
  faults.beforeCommit = () => {
    throw Object.assign(new Error("full"), { errcode: 13 });
  };
  expect(() => host.binding.signOut({})).toThrow("ACCOUNT_DEVICE_REMOVAL_INCOMPLETE");
  expect(host.binding.deviceRemoval()).toBe("pending");
  const restarted = start(root, { beforeCommit: faults.beforeCommit });
  expect(() => restarted.owner.authenticate(device.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
});
