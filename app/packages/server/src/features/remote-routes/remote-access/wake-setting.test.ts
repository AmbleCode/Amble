import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import {
  enrollTest,
  PairingSnapshot,
  closeTestSnapshots,
  seedLegacyDeveloper,
} from "../../pairing/client-identity/testing.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { RemoteAccess } from "./access.js";
import { allowsHostCapability } from "./host-capabilities.js";

function fixture() {
  const home = mkdtempSync(path.join(tmpdir(), "amble-owner-wake-"));
  const store = new PairingSnapshot(home);
  return {
    home,
    store,
    access: new RemoteAccess(store, () => {}),
    restart: () => new RemoteAccess(new PairingSnapshot(home), () => {}),
  };
}

test("wake is default-off, owner-set, persisted and revocation-cleared", () => {
  const { home, access, restart } = fixture();
  try {
    const invitation = access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const device = enrollTest(access, invitation.code, "Pixel 10");

    // Default off: pairing never implies wake.
    expect(access.wakeAllowed(device.principalId)).toBe(false);

    // Explicit opt-in persists across a host restart.
    expect(access.setWakeEnabled(device.principalId, true)).toBe(true);
    expect(access.wakeAllowed(device.principalId)).toBe(true);
    expect(restart().wakeAllowed(device.principalId)).toBe(true);

    // The owner can turn it off again.
    expect(access.setWakeEnabled(device.principalId, false)).toBe(true);
    expect(access.wakeAllowed(device.principalId)).toBe(false);

    // Revocation clears wake even when it was enabled.
    expect(access.setWakeEnabled(device.principalId, true)).toBe(true);
    access.revoke(device.principalId);
    expect(access.wakeAllowed(device.principalId)).toBe(false);
    expect(restart().wakeAllowed(device.principalId)).toBe(false);
  } finally {
    closeTestSnapshots();
    rmSync(home, { recursive: true, force: true });
  }
});

test("an unknown principal cannot be opted in and never wakes", () => {
  const { home, access } = fixture();
  try {
    expect(access.setWakeEnabled("missing", true)).toBe(false);
    expect(access.wakeAllowed("missing")).toBe(false);
  } finally {
    closeTestSnapshots();
    rmSync(home, { recursive: true, force: true });
  }
});

test("host wake level uses live roles, replaces device flags, and denies revoked or unknown principals", () => {
  const { home, access, restart, store } = fixture();
  try {
    const ownerInvite = access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const owner = enrollTest(access, ownerInvite.code, "Owner");
    const otherInvite = access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const other = enrollTest(access, otherInvite.code, "Second owner");
    // A stored Developer record is read as a Viewer; its Wake-on-LAN opt-in is dropped.
    const developer = seedLegacyDeveloper(store, {
      projectIds: ["project-a"],
      extra: { wakeOnLan: true },
    });
    const owners = { wake: { enabled: true, minimumRole: "owner" as const } };
    const developers = { wake: { enabled: true, minimumRole: "developer" as const } };
    access.setWakeEnabled(owner.principalId, true);
    // Each device's own flag is the only gate; no host rule widens it to other devices.
    expect(access.wakeAllowed(owner.principalId)).toBe(true);
    expect(access.wakeAllowed(other.principalId)).toBe(false);
    expect(access.wakeAllowed(developer.principalId)).toBe(false);
    expect(access.wakeAllowed(other.principalId, owners)).toBe(false);
    expect(access.requirePrincipal(developer.principalId).viewer).toBe(true);
    expect(access.wakeAllowed(developer.principalId, owners)).toBe(false);
    expect(access.wakeAllowed(owner.principalId, developers)).toBe(true);
    expect(restart().wakeAllowed(developer.principalId, developers)).toBe(false);
    // A retired saved rule cannot disable a device that opted in.
    expect(
      access.wakeAllowed(owner.principalId, { wake: { ...developers.wake, enabled: false } }),
    ).toBe(true);
    expect(access.wakeAllowed("missing", developers)).toBe(false);
    access.revoke(developer.principalId);
    expect(access.wakeAllowed(developer.principalId, developers)).toBe(false);
    expect(allowsHostCapability(developers, "wake", "viewer")).toBe(false);
  } finally {
    closeTestSnapshots();
    rmSync(home, { recursive: true, force: true });
  }
});
