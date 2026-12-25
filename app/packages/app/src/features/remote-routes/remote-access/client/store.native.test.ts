import { createHash } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import {
  allOwnerRecords,
  checkOwnerCapacity,
  forgetOwnerRecord,
  readOwnerRecord,
  saveOwnerLanOffer,
  saveOwnerAccountRelayRoute,
  saveOwnerOverlayOffer,
  saveOwnerRecord,
  saveOwnerRelayOffer,
} from "./store.native";

const storage = vi.hoisted(() => new Map<string, string>());
const device = vi.hoisted(() => ({ locked: false }));
vi.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  isAvailableAsync: async () => true,
  getItemAsync: async (key: string) => {
    // What iOS reports for a "when unlocked" item while the phone is locked.
    if (device.locked) throw new Error("User interaction is not allowed.");
    return storage.get(key) ?? null;
  },
  setItemAsync: async (key: string, value: string) => {
    storage.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    storage.delete(key);
  },
}));
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "sha256" },
  digestStringAsync: async (_algorithm: string, value: string) =>
    createHash("sha256").update(value).digest("hex"),
}));

const record = (serverId: string) => ({
  principalId: "device",
  label: "Owner",
  credential: "test-secret",
  permissions: ["workspace.read" as const],
  offer: {
    serverId,
    daemonPublicKeyB64: "test-key",
    relayEndpoint: "localhost:1234",
    relayUseTls: false,
  },
});
beforeEach(() => {
  storage.clear();
  device.locked = false;
});

it("a locked phone is temporary, never a reason to pair again", async () => {
  await saveOwnerRecord(record("host"));
  device.locked = true;
  await expect(readOwnerRecord("host")).rejects.toThrow("OWNER_STORAGE_UNAVAILABLE");
  await expect(allOwnerRecords()).rejects.toThrow("OWNER_STORAGE_UNAVAILABLE");
  device.locked = false;
  expect(await readOwnerRecord("host")).toEqual(record("host"));
});

it("one missing item does not hide the other saved computers", async () => {
  await saveOwnerRecord(record("gone"));
  const gone = [...storage.keys()].find((key) => key !== "amble.owner.hosts.v1");
  await saveOwnerRecord(record("kept"));
  storage.delete(gone!);
  expect(await allOwnerRecords()).toEqual([record("kept")]);
  await expect(readOwnerRecord("gone")).rejects.toThrow("OWNER_REPAIR_REQUIRED");
});

it("conditional account deletion preserves a queued manual replacement and its preview", async () => {
  const old = { ...record("same-host"), accountPaired: true };
  await saveOwnerRecord(old);
  const captured = await readOwnerRecord("same-host");
  const replacement = {
    ...old,
    principalId: "manual-device",
    credential: "manual-secret",
    accountPaired: false,
  };
  await saveOwnerRecord(replacement);
  const close = vi.fn(async () => {});
  expect(await forgetOwnerRecord("same-host", captured, close)).toBe(false);
  expect(close).not.toHaveBeenCalled();
  expect(await readOwnerRecord("same-host")).toEqual(replacement);
});

it("persists the approved identity and credential only in secure records", async () => {
  await saveOwnerRecord(record("host"));
  expect(await readOwnerRecord("host")).toEqual(record("host"));
  expect(storage.get("amble.owner.hosts.v1")).not.toContain("test-secret");
  expect(storage.get("amble.owner.hosts.v1")).not.toContain("localhost");
});

it("bounds new host enrollment, permits replacement, and releases capacity when forgotten", async () => {
  for (let index = 0; index < 16; index++) await saveOwnerRecord(record(`host-${index}`));
  await expect(checkOwnerCapacity("extra")).rejects.toThrow("OWNER_HOST_LIMIT");
  await saveOwnerRecord({ ...record("host-0"), credential: "replacement" });
  expect((await readOwnerRecord("host-0")).credential).toBe("replacement");
  await forgetOwnerRecord("host-0");
  await expect(readOwnerRecord("host-0")).rejects.toThrow("OWNER_REPAIR_REQUIRED");
  await saveOwnerRecord(record("extra"));
  expect(JSON.parse(storage.get("amble.owner.hosts.v1")!)).toHaveLength(16);
});

it("does not reserve a host slot before successful enrollment", async () => {
  for (let index = 0; index < 32; index++) await checkOwnerCapacity(`unsubmitted-${index}`);
  expect(storage.size).toBe(0);
});

it("rejects a stored record under another host identity", async () => {
  await saveOwnerRecord(record("host"));
  const key = [...storage.keys()].find((storedKey) => storedKey !== "amble.owner.hosts.v1")!;
  storage.set(key, JSON.stringify(record("other-host")));
  await expect(readOwnerRecord("host")).rejects.toThrow("OWNER_IDENTITY_DENIED");
});

it("persists and withdraws relay routing without replacing the original Nearby pin", async () => {
  const original = {
    ...record("host"),
    offer: {
      kind: "amble-owner-lan-v1" as const,
      serverId: "host",
      daemonPublicKeyB64: "A".repeat(43) + "=",
      endpoint: { address: "192.168.1.2", port: 6792 },
    },
  };
  const relayOffer = {
    ...record("host").offer,
    daemonPublicKeyB64: original.offer.daemonPublicKeyB64,
  };
  await saveOwnerRecord(original);
  await saveOwnerRelayOffer(original, relayOffer);
  expect(await readOwnerRecord("host")).toEqual({ ...original, relayOffer });
  await saveOwnerRelayOffer(original, null);
  expect(await readOwnerRecord("host")).toEqual(original);
  await expect(saveOwnerRelayOffer(original, { ...relayOffer, serverId: "other" })).rejects.toThrow(
    "OWNER_IDENTITY_DENIED",
  );
});

it("late route metadata cannot overwrite re-enrollment or resurrect a forgotten pairing", async () => {
  const original = record("host");
  await saveOwnerRecord(original);
  const replacing = saveOwnerRecord({ ...original, credential: "replacement" });
  const late = saveOwnerRelayOffer(original, original.offer);
  await replacing;
  await expect(late).rejects.toThrow("OWNER_IDENTITY_DENIED");
  expect((await readOwnerRecord("host")).credential).toBe("replacement");
  const deleting = forgetOwnerRecord("host");
  const afterRemoval = saveOwnerRelayOffer(original, original.offer);
  await deleting;
  await expect(afterRemoval).rejects.toThrow("OWNER_REPAIR_REQUIRED");
  await expect(readOwnerRecord("host")).rejects.toThrow("OWNER_REPAIR_REQUIRED");
});

it("persists and withdraws overlay routing without replacing the original Nearby pin", async () => {
  const original = {
    ...record("host"),
    offer: {
      kind: "amble-owner-lan-v1" as const,
      serverId: "host",
      daemonPublicKeyB64: "A".repeat(43) + "=",
      endpoint: { address: "192.168.1.2", port: 6792 },
    },
  };
  const overlayOffer = {
    kind: "amble-owner-overlay-v1" as const,
    serverId: "host",
    daemonPublicKeyB64: original.offer.daemonPublicKeyB64,
    endpoint: { address: "100.101.102.103", port: 6792 },
  };
  await saveOwnerRecord(original);
  await saveOwnerOverlayOffer(original, overlayOffer);
  expect(await readOwnerRecord("host")).toEqual({ ...original, overlayOffer });
  await saveOwnerOverlayOffer(original, null);
  expect(await readOwnerRecord("host")).toEqual(original);
  await expect(
    saveOwnerOverlayOffer(original, { ...overlayOffer, serverId: "other" }),
  ).rejects.toThrow("OWNER_IDENTITY_DENIED");
});

it("persists and withdraws an authenticated LAN route for a relay-paired developer", async () => {
  const original = {
    ...record("host"),
    offer: {
      ...record("host").offer,
      daemonPublicKeyB64: "A".repeat(43) + "=",
    },
  };
  const lanOffer = {
    kind: "amble-owner-lan-v1" as const,
    serverId: "host",
    daemonPublicKeyB64: original.offer.daemonPublicKeyB64,
    endpoint: { address: "192.168.1.44", port: 6792 },
  };
  await saveOwnerRecord(original);
  await saveOwnerLanOffer(original, lanOffer);
  expect(await readOwnerRecord("host")).toEqual({ ...original, lanOffer });
  await saveOwnerLanOffer(original, null);
  expect(await readOwnerRecord("host")).toEqual(original);
  await expect(saveOwnerLanOffer(original, { ...lanOffer, serverId: "other" })).rejects.toThrow(
    "OWNER_IDENTITY_DENIED",
  );
});

it("reads a saved Developer connection as a Viewer and writes it back narrowed", async () => {
  const developer = {
    ...record("dev-host"),
    permissions: ["workspace.read" as const, "workspace.write" as const, "daemon.read" as const],
  };
  await saveOwnerRecord(developer);
  const read = await readOwnerRecord("dev-host");
  expect(read.permissions).toEqual(["daemon.read"]);
  const key = [...storage.keys()].find(
    (name) => name.startsWith("amble.owner.") && name.length > 20,
  )!;
  expect(JSON.parse(storage.get(key)!).permissions).toEqual(["daemon.read"]);
  // An Owner record is never rewritten or narrowed.
  const owner = {
    ...record("owner-host"),
    permissions: ["daemon.manage" as const, "workspace.write" as const],
  };
  await saveOwnerRecord(owner);
  expect(await readOwnerRecord("owner-host")).toEqual(owner);
});

const pin = "A".repeat(43) + "=";
const moved = {
  serverId: "host",
  daemonPublicKeyB64: pin,
  relayEndpoint: "moved.example.test:443",
  relayUseTls: true,
};
const accountRecord = () => ({
  ...record("host"),
  accountPaired: true,
  offer: { ...record("host").offer, daemonPublicKeyB64: pin },
});

it("an account relay move changes only the saved address", async () => {
  const original = accountRecord();
  await saveOwnerRecord(original);
  expect(await saveOwnerAccountRelayRoute(moved, () => true)).toBe(true);
  expect(await readOwnerRecord("host")).toEqual({ ...original, offer: moved });
  expect(await saveOwnerAccountRelayRoute(moved, () => true)).toBe(false);
});

it("an account relay move on a Nearby pairing keeps its original pin", async () => {
  const original = {
    ...accountRecord(),
    offer: {
      kind: "amble-owner-lan-v1" as const,
      serverId: "host",
      daemonPublicKeyB64: pin,
      endpoint: { address: "192.168.1.2", port: 6792 },
    },
  };
  await saveOwnerRecord(original);
  expect(await saveOwnerAccountRelayRoute(moved, () => true)).toBe(true);
  expect(await readOwnerRecord("host")).toEqual({ ...original, relayOffer: moved });
});

it.each([["another daemon key", { ...moved, daemonPublicKeyB64: "B".repeat(43) + "=" }]])(
  "refuses an account relay route with %s",
  async (_name, substituted) => {
    const original = accountRecord();
    await saveOwnerRecord(original);
    await expect(saveOwnerAccountRelayRoute(substituted, () => true)).rejects.toThrow(
      "OWNER_IDENTITY_DENIED",
    );
    expect(await readOwnerRecord("host")).toEqual(original);
  },
);

it("leaves manual pairings, ended account sessions and forgotten computers alone", async () => {
  const manual = { ...accountRecord(), accountPaired: false };
  await saveOwnerRecord(manual);
  expect(await saveOwnerAccountRelayRoute(moved, () => true)).toBe(false);
  expect(await readOwnerRecord("host")).toEqual(manual);
  await saveOwnerRecord(accountRecord());
  expect(await saveOwnerAccountRelayRoute(moved, () => false)).toBe(false);
  expect(await readOwnerRecord("host")).toEqual(accountRecord());
  await forgetOwnerRecord("host");
  await expect(saveOwnerAccountRelayRoute(moved, () => true)).rejects.toThrow(
    "OWNER_REPAIR_REQUIRED",
  );
});
