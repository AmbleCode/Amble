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

test("an explicit host wake rule admits live owners and disabled denies them", () => {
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
    const disabled = { wake: { enabled: false, minimumRole: "owner" as const } };

    // This is the Overview switch's documented behavior: without a legacy per-device flag,
    // enabling the saved rule must admit live Owners on both device and restart.
    expect(access.wakeAllowed(owner.principalId, owners)).toBe(true);
    expect(access.wakeAllowed(other.principalId, owners)).toBe(true);
    expect(restart().wakeAllowed(owner.principalId, owners)).toBe(true);
    expect(access.wakeAllowed(owner.principalId, developers)).toBe(true);
    expect(access.wakeAllowed(owner.principalId, disabled)).toBe(false);
    // A disabled rule overrides an old per-device opt-in; no rule keeps the legacy flag.
    access.setWakeEnabled(owner.principalId, true);
    expect(access.wakeAllowed(owner.principalId, disabled)).toBe(false);
    expect(access.wakeAllowed(owner.principalId)).toBe(true);
    expect(access.wakeAllowed(other.principalId)).toBe(false);
    // Viewers, converted Developers, revoked and unknown principals never wake.
    expect(access.wakeAllowed(developer.principalId, owners)).toBe(false);
    expect(access.wakeAllowed(developer.principalId, developers)).toBe(false);
    expect(access.requirePrincipal(developer.principalId).viewer).toBe(true);
    expect(access.wakeAllowed("missing", owners)).toBe(false);
    access.revoke(owner.principalId);
    expect(access.wakeAllowed(owner.principalId, owners)).toBe(false);
    expect(allowsHostCapability(developers, "wake", "viewer")).toBe(false);
  } finally {
    closeTestSnapshots();
    rmSync(home, { recursive: true, force: true });
  }
});
