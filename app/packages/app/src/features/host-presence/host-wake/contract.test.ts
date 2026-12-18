import { describe, expect, it } from "vitest";
import {
  GLOBAL_WAKE_BROADCAST,
  HostWakeError,
  IPV6_ALL_NODES_MULTICAST,
  MAX_WAKE_TARGETS,
  NO_WAKE,
  WAKE_BROADCAST_PORT,
  WAKE_PORTS,
  isAllowedWakeDestination,
  isLocalWakeAddress,
  isValidWakeMac,
  validWakeTargets,
  wakeMagicPacket,
  wakeTargetDestinations,
  type WakeTarget,
} from "./contract";
import { normalizeWakeGrant } from "./grant-cache";

const MAC = "02:11:22:33:44:55";
const TARGET: WakeTarget = { mac: MAC, broadcast: "192.168.1.255" };

describe("wake packet construction", () => {
  it("is a fixed 102-byte packet on the standard wake ports", () => {
    const packet = wakeMagicPacket(MAC);
    expect(WAKE_BROADCAST_PORT).toBe(9);
    expect(WAKE_PORTS).toEqual([9, 7]);
    expect(packet).toHaveLength(6 + 16 * 6);
    expect(Array.from(packet.slice(0, 6))).toEqual([255, 255, 255, 255, 255, 255]);
    for (let index = 6; index < packet.length; index += 6) {
      expect(Array.from(packet.slice(index, index + 6))).toEqual([2, 17, 34, 51, 68, 85]);
    }
  });

  it("rejects malformed, zero and multicast MACs with a typed denial", () => {
    for (const invalid of ["", "bad", "02:11:22:33:44", "00:00:00:00:00:00", "01:11:22:33:44:55"]) {
      expect(() => wakeMagicPacket(invalid)).toThrow(HostWakeError);
      try {
        wakeMagicPacket(invalid);
      } catch (error) {
        expect((error as HostWakeError).code).toBe("WAKE_SEND_FAILED");
      }
    }
    expect(isValidWakeMac(MAC)).toBe(true);
  });

  it("accepts only private and link-local IPv4 addresses", () => {
    for (const address of ["10.0.0.255", "172.16.4.255", "172.31.255.255", "192.168.1.255"]) {
      expect(isLocalWakeAddress(address)).toBe(true);
    }
    for (const address of ["8.8.8.8", "172.32.0.1", "192.169.1.1", "255.255.255.255", "1.2.3"]) {
      expect(isLocalWakeAddress(address)).toBe(false);
    }
  });

  it("allows only private/link-local IPv4, limited broadcast and ff02::1 destinations", () => {
    expect(isAllowedWakeDestination(GLOBAL_WAKE_BROADCAST)).toBe(true);
    expect(isAllowedWakeDestination(IPV6_ALL_NODES_MULTICAST)).toBe(true);
    expect(isAllowedWakeDestination("FF02::1")).toBe(true);
    expect(isAllowedWakeDestination("10.0.0.3")).toBe(true);
    expect(isAllowedWakeDestination("192.168.1.255")).toBe(true);
    expect(isAllowedWakeDestination("8.8.8.8")).toBe(false);
    expect(isAllowedWakeDestination("ff02::2")).toBe(false);
    expect(isAllowedWakeDestination("not-an-ip")).toBe(false);
  });

  it("builds host-derived destinations plus the limited broadcast", () => {
    expect(wakeTargetDestinations(TARGET)).toEqual(["192.168.1.255", GLOBAL_WAKE_BROADCAST]);
    expect(wakeTargetDestinations({ ...TARGET, address: "192.168.1.20" })).toEqual([
      "192.168.1.255",
      "192.168.1.20",
      GLOBAL_WAKE_BROADCAST,
    ]);
  });
});

describe("cached target normalization", () => {
  it("keeps only valid local targets, addresses, deduplicated and capped", () => {
    const addressed = { ...TARGET, address: "192.168.1.20" };
    const valid = validWakeTargets([
      TARGET,
      TARGET,
      addressed,
      { mac: "00:00:00:00:00:00", broadcast: "192.168.1.255" },
      { mac: "01:11:22:33:44:55", broadcast: "192.168.1.255" },
      { mac: "02:aa:bb:cc:dd:ee", broadcast: "255.255.255.255" },
      { mac: "02:aa:bb:cc:dd:ee", broadcast: "8.8.8.8" },
      { mac: "02:aa:bb:cc:dd:ee", broadcast: "192.168.1.255", address: "8.8.8.8" },
      { mac: "02:aa:bb:cc:dd:ee", broadcast: "192.168.1.255", address: "192.168.1.255" },
    ]);
    expect(valid).toEqual([TARGET, addressed]);

    const many = Array.from({ length: 12 }, (_, index) => ({
      mac: `02:11:22:33:44:${index.toString(16).padStart(2, "0")}`,
      broadcast: `192.168.${index}.255`,
    }));
    expect(validWakeTargets(many)).toHaveLength(MAX_WAKE_TARGETS);
  });

  it("never caches an ungranted or malformed grant", () => {
    expect(normalizeWakeGrant(undefined)).toEqual(NO_WAKE);
    expect(normalizeWakeGrant({ allowed: false, targets: [TARGET] })).toEqual(NO_WAKE);
    expect(normalizeWakeGrant({ allowed: true })).toEqual({ allowed: true, targets: [] });
    expect(
      normalizeWakeGrant({ allowed: true, targets: [{ mac: "bad", broadcast: "8.8.8.8" }] }),
    ).toEqual({ allowed: true, targets: [] });
    expect(normalizeWakeGrant({ allowed: true, targets: [TARGET] })).toEqual({
      allowed: true,
      targets: [TARGET],
    });
    expect(
      normalizeWakeGrant({
        allowed: true,
        targets: [{ ...TARGET, address: "192.168.1.20" }],
      }),
    ).toEqual({
      allowed: true,
      targets: [{ ...TARGET, address: "192.168.1.20" }],
    });
  });
});
