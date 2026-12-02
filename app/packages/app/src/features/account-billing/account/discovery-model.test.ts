import { expect, test } from "vitest";
import { reconcileDiscoveredHosts, resolveHostPlatform } from "./discovery-model";
import type { HostProfile } from "@/types/host-connection";
const now = Date.parse("2026-09-12T20:00:00Z");
const key = "A".repeat(43) + "=",
  otherKey = "B".repeat(42) + "A=";
const offer = {
  serverId: "host",
  daemonPublicKeyB64: key,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const entry = { offer, expiresAt: new Date(now + 90000).toISOString() };
const saved = (
  keys: string[],
  serverId = "host",
): Pick<HostProfile, "serverId" | "connections"> => ({
  serverId,
  connections: keys.map((daemonPublicKeyB64, i) => ({
    id: `relay-${i}`,
    type: "relay",
    relayEndpoint: "old.example.test:443",
    daemonPublicKeyB64,
  })),
});
test("only exact host ID plus pinned key marks a saved connection", () => {
  expect(reconcileDiscoveredHosts([entry], [], now)[0]!.relation).toBe("discovered");
  expect(reconcileDiscoveredHosts([entry], [saved([key], "other-host")], now)[0]!.relation).toBe(
    "discovered",
  );
  expect(reconcileDiscoveredHosts([entry], [saved([key])], now)[0]!.relation).toBe("saved");
  expect(reconcileDiscoveredHosts([entry], [saved([])], now)[0]!.relation).toBe("unverified");
  expect(
    reconcileDiscoveredHosts(
      [entry],
      [
        {
          serverId: "host",
          connections: [{ id: "pipe", type: "directPipe", path: "private-pipe" }],
        },
      ],
      now,
    )[0]!.relation,
  ).toBe("unverified");
});
test("any different saved key or conflicting directory key remains a conflict", () => {
  for (const keys of [[otherKey], [key, otherKey]])
    expect(reconcileDiscoveredHosts([entry], [saved(keys)], now)[0]!.relation).toBe("key-changed");
  const conflict = { ...entry, offer: { ...offer, daemonPublicKeyB64: otherKey } };
  expect(reconcileDiscoveredHosts([entry, conflict], [], now).map((row) => row.relation)).toEqual([
    "key-changed",
    "key-changed",
  ]);
});
test("expired rows disappear and reconciliation never rewrites offers or saved connections", () => {
  const profiles = [saved([key])],
    entries = [structuredClone(entry)];
  const before = JSON.stringify({ profiles, entries });
  const result = reconcileDiscoveredHosts(entries, profiles, now);
  result[0]!.entry.offer.relayEndpoint = "changed";
  expect(JSON.stringify({ profiles, entries })).toBe(before);
  expect(reconcileDiscoveredHosts(entries, profiles, now + 90000)).toEqual([]);
});
test("display name prefers a saved label, then the directory OS hostname, never the server id", () => {
  const named = { ...entry, offer: { ...offer, hostname: "WORKSTN-7K2Q9D4" } };
  expect(reconcileDiscoveredHosts([named], [], now)[0]!.displayName).toBe("WORKSTN 7K2Q9D4");
  expect(
    reconcileDiscoveredHosts(
      [named],
      [{ ...saved([key]), label: "My Mac", hostname: "stale-host" }],
      now,
    )[0]!.displayName,
  ).toBe("My Mac");
  // Older directory payloads carry no name; the fallback replaces the bare id.
  const anonymous = reconcileDiscoveredHosts([entry], [], now)[0]!.displayName;
  expect(anonymous).toBe("Unknown computer");
  expect(anonymous).not.toContain(offer.serverId);
});
test("platform resolution accepts only the known values and defaults to null", () => {
  expect(resolveHostPlatform({ platform: "macos" })).toBe("macos");
  expect(resolveHostPlatform({ platform: "windows" })).toBe("windows");
  expect(resolveHostPlatform({ platform: "linux" })).toBe("linux");
  expect(resolveHostPlatform({ platform: "freebsd" })).toBeNull();
  expect(resolveHostPlatform({ platform: "" })).toBeNull();
  expect(resolveHostPlatform({})).toBeNull();
  expect(resolveHostPlatform(null)).toBeNull();
  expect(resolveHostPlatform(undefined)).toBeNull();
});
test("a discovered host carries the platform advertised by its offer", () => {
  const platformEntry = { ...entry, offer: { ...offer, platform: "windows" as const } };
  expect(reconcileDiscoveredHosts([platformEntry], [], now)[0]!.platform).toBe("windows");
  expect(reconcileDiscoveredHosts([entry], [], now)[0]!.platform).toBeNull();
  const savedPlatform = { ...saved([key]), platform: "linux" };
  expect(reconcileDiscoveredHosts([entry], [savedPlatform], now)[0]!.platform).toBe("linux");
});
test("a computer saved on this device keeps its chosen icon", () => {
  const appearance = { color: "teal" as const, icon: "macos", badgeDisplay: null };
  const [row] = reconcileDiscoveredHosts([entry], [{ ...saved([key]), appearance }], now);
  expect(row!.appearance).toEqual(appearance);
  expect(reconcileDiscoveredHosts([entry], [], now)[0]!.appearance).toBeNull();
});
