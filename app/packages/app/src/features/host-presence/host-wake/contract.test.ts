import { describe, expect, it } from "vitest";
import {
  HostWakeError,
  MAX_WAKE_TARGETS,
  NO_WAKE,
  WAKE_BROADCAST_PORT,
  isLocalWakeAddress,
  isValidWakeMac,
  validWakeTargets,
  wakeMagicPacket,
  type WakeTarget,
} from "./contract";
import { normalizeWakeGrant } from "./grant-cache";

const MAC = "02:11:22:33:44:55";
const TARGET: WakeTarget = { mac: MAC, broadcast: "192.168.1.255" };

describe("wake packet construction", () => {
  it("is a fixed 102-byte packet on the standard port", () => {
    const packet = wakeMagicPacket(MAC);
    expect(WAKE_BROADCAST_PORT).toBe(9);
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

  it("accepts only private and link-local broadcast addresses", () => {
    for (const address of ["10.0.0.255", "172.16.4.255", "172.31.255.255", "192.168.1.255"]) {
      expect(isLocalWakeAddress(address)).toBe(true);
    }
    for (const address of ["8.8.8.8", "172.32.0.1", "192.169.1.1", "255.255.255.255", "1.2.3"]) {
      expect(isLocalWakeAddress(address)).toBe(false);
    }
  });
});

describe("cached target normalization", () => {
  it("keeps only valid local targets, deduplicated and capped", () => {
    const valid = validWakeTargets([
      TARGET,
      TARGET,
      { mac: "00:00:00:00:00:00", broadcast: "192.168.1.255" },
      { mac: "01:11:22:33:44:55", broadcast: "192.168.1.255" },
      { mac: "02:aa:bb:cc:dd:ee", broadcast: "255.255.255.255" },
      { mac: "02:aa:bb:cc:dd:ee", broadcast: "8.8.8.8" },
    ]);
    expect(valid).toEqual([TARGET]);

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
  });
});
