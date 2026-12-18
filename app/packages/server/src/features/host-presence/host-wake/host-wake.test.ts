import { describe, expect, it } from "vitest";
import type { NetworkInterfaceInfo } from "node:os";
import {
  HostWakeError,
  HostWakePolicy,
  MAX_WAKE_TARGETS,
  WAKE_BROADCAST_PORT,
  createHostWake,
  isLocalWakeAddress,
  isValidWakeMac,
  localWakeTargets,
  wakeMagicPacket,
  type HostWakeHostAccount,
  type WakeTarget,
} from "./index.js";

const MAC = "02:11:22:33:44:55";
const TARGET: WakeTarget = { mac: MAC, broadcast: "192.168.1.255" };

function interfaces(...entries: NetworkInterfaceInfo[]) {
  return { ethernet: entries };
}

function adapter(overrides: Partial<NetworkInterfaceInfo> = {}): NetworkInterfaceInfo {
  return {
    address: "192.168.2.10",
    netmask: "255.255.254.0",
    family: "IPv4",
    mac: MAC,
    internal: false,
    cidr: "192.168.2.10/23",
    ...overrides,
  };
}

describe("wake packet construction", () => {
  it("builds six FF bytes followed by sixteen exact MAC repetitions", () => {
    const packet = wakeMagicPacket(MAC);
    expect(packet).toHaveLength(6 + 16 * 6);
    expect(Array.from(packet.slice(0, 6))).toEqual([255, 255, 255, 255, 255, 255]);
    for (let index = 6; index < packet.length; index += 6) {
      expect(Array.from(packet.slice(index, index + 6))).toEqual([2, 17, 34, 51, 68, 85]);
    }
  });

  it("rejects malformed, zero and multicast adapters with a typed denial", () => {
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

  it("defaults to the standard wake port", () => {
    expect(WAKE_BROADCAST_PORT).toBe(9);
  });
});

describe("local target discovery", () => {
  it("derives the subnet broadcast and drops loopback, public and unusable adapters", () => {
    expect(
      localWakeTargets(
        interfaces(
          adapter(),
          adapter({ internal: true }),
          adapter({ mac: "00:00:00:00:00:00" }),
          adapter({ address: "8.8.8.8", netmask: "255.255.255.0" }),
          adapter({ mac: "01:11:22:33:44:55" }),
        ),
      ),
    ).toEqual([{ mac: MAC, broadcast: "192.168.3.255", address: "192.168.2.10" }]);
  });

  it("keeps only the physical LAN adapter for a host with virtual and APIPA adapters", () => {
    const realtek = "9c:6b:00:51:91:11";
    const result = localWakeTargets({
      "vEthernet (WSL (Hyper-V firewall))": [
        adapter({
          address: "172.24.160.1",
          netmask: "255.255.240.0",
          mac: "00:15:5d:da:2d:46",
          cidr: "172.24.160.1/20",
        }),
      ],
      "Ethernet 3": [
        adapter({
          address: "192.168.56.1",
          netmask: "255.255.255.0",
          mac: "0a:00:27:00:00:0e",
          cidr: "192.168.56.1/24",
        }),
      ],
      "Ethernet 2": [
        adapter({
          address: "169.254.23.7",
          netmask: "255.255.0.0",
          mac: realtek,
          cidr: "169.254.23.7/16",
        }),
      ],
      Ethernet: [
        adapter({
          address: "10.0.0.3",
          netmask: "255.255.255.0",
          mac: realtek,
          cidr: "10.0.0.3/24",
        }),
      ],
      "Wi-Fi": [],
    });
    expect(result).toEqual([{ mac: realtek, broadcast: "10.0.0.255", address: "10.0.0.3" }]);
  });

  it("ranks the default-route adapter first without letting virtual adapters crowd it", () => {
    const virtual = Array.from({ length: 10 }, (_, index) => [
      `vEthernet (${index})`,
      [
        adapter({
          address: `172.${20 + index}.0.1`,
          netmask: "255.255.240.0",
          mac: `00:15:5d:00:00:${index.toString(16).padStart(2, "0")}`,
        }),
      ],
    ]);
    const result = localWakeTargets(
      {
        ...Object.fromEntries(virtual),
        "Wi-Fi": [
          adapter({
            address: "192.168.50.10",
            netmask: "255.255.255.0",
            mac: "aa:bb:cc:dd:ee:01",
            cidr: "192.168.50.10/24",
          }),
        ],
        Ethernet: [
          adapter({
            address: "10.0.0.3",
            netmask: "255.255.255.0",
            mac: "9c:6b:00:51:91:11",
            cidr: "10.0.0.3/24",
          }),
        ],
      },
      { defaultRouteAddress: "192.168.50.10" },
    );
    expect(result[0]).toEqual({
      mac: "aa:bb:cc:dd:ee:01",
      broadcast: "192.168.50.255",
      address: "192.168.50.10",
    });
    expect(result).toHaveLength(2);
  });

  it("deduplicates identical adapters and caps the grant", () => {
    const repeated = localWakeTargets(interfaces(adapter(), adapter()));
    expect(repeated).toEqual([{ mac: MAC, broadcast: "192.168.3.255", address: "192.168.2.10" }]);

    const many = Array.from({ length: 12 }, (_, index) =>
      adapter({
        address: `192.168.${index}.10`,
        netmask: "255.255.255.0",
        mac: `02:11:22:33:44:${index.toString(16).padStart(2, "0")}`,
      }),
    );
    expect(localWakeTargets(interfaces(...many))).toHaveLength(MAX_WAKE_TARGETS);
  });
});

describe("per-device wake permission", () => {
  it("defaults off, isolates devices and revokes", () => {
    const policy = new HostWakePolicy();
    expect(policy.allowed("a")).toBe(false);
    policy.set("a", true);
    expect(policy.allowed("a")).toBe(true);
    expect(policy.allowed("b")).toBe(false);
    policy.set("a", false);
    expect(policy.allowed("a")).toBe(false);
    policy.set("a", true);
    policy.forget("a");
    expect(policy.allowed("a")).toBe(false);
  });
});

function setup(overrides: { targets?: WakeTarget[]; signedIn?: boolean } = {}) {
  const policy = new HostWakePolicy();
  const hostAccount: HostWakeHostAccount = { signedIn: () => overrides.signedIn ?? true };
  const wake = createHostWake({
    policy,
    hostAccount,
    discoverTargets: () => overrides.targets ?? [TARGET],
  });
  return { wake, policy };
}

describe("host wake online sync", () => {
  it("denies the grant when the host is not signed in", () => {
    const { wake, policy } = setup({ signedIn: false });
    policy.set("phone", true);
    expect(wake.grant("phone")).toEqual({ ok: false, code: "ACCOUNT_AUTH_REQUIRED" });
  });

  it("denies an unauthenticated host even with a permissive policy", () => {
    const policy = new HostWakePolicy();
    policy.set("phone", true);
    const wake = createHostWake({
      policy,
      hostAccount: { signedIn: () => false },
      discoverTargets: () => [TARGET],
    });
    const result = wake.grant("phone");
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ code: "ACCOUNT_AUTH_REQUIRED" });
  });

  it("defaults off and isolates devices when the host is signed in", () => {
    const { wake, policy } = setup();
    expect(wake.grant("phone")).toEqual({ ok: false, code: "WAKE_PERMISSION_DENIED" });
    expect(wake.grant("other")).toEqual({ ok: false, code: "WAKE_PERMISSION_DENIED" });
    policy.set("phone", true);
    expect(wake.grant("phone")).toEqual({ ok: true, grant: { allowed: true, targets: [TARGET] } });
    expect(wake.grant("other")).toEqual({ ok: false, code: "WAKE_PERMISSION_DENIED" });
  });

  it("reports unavailable when the signed-in host has no wake adapter", () => {
    const { wake, policy } = setup({ targets: [] });
    policy.set("phone", true);
    expect(wake.grant("phone")).toEqual({ ok: false, code: "WAKE_UNAVAILABLE" });
  });

  it("returns only the host's own adapters, capped", () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      mac: `02:11:22:33:44:${index.toString(16).padStart(2, "0")}`,
      broadcast: `192.168.${index}.255`,
    }));
    const { wake, policy } = setup({ targets: many });
    policy.set("phone", true);
    const result = wake.grant("phone");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.grant.targets).toHaveLength(MAX_WAKE_TARGETS);
  });
});
