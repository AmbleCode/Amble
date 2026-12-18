import { createSocket } from "node:dgram";
import type { NetworkInterfaceInfo } from "node:os";
import { describe, expect, it, vi } from "vitest";
import {
  GLOBAL_WAKE_BROADCAST,
  IPV6_ALL_NODES_MULTICAST,
  WAKE_PORTS,
  WAKE_SEND_ERROR,
  WAKE_TARGET_ERROR,
  buildWakePacket,
  isAllowedWakeBroadcast,
  isAllowedWakeDestination,
  isValidWakeMac,
  localDirectedBroadcasts,
  localIpv6Interfaces,
  planWakeDestinations,
  sendWakePacket,
} from "./wake-sender.js";

vi.mock("node:dgram", () => ({ createSocket: vi.fn() }));

const interfaces = {
  Ethernet: [
    {
      address: "10.0.0.3",
      netmask: "255.255.255.0",
      family: "IPv4",
      mac: "9c:6b:00:51:91:11",
      internal: false,
      cidr: "10.0.0.3/24",
    },
  ],
  "vEthernet (WSL (Hyper-V firewall))": [
    {
      address: "172.24.160.1",
      netmask: "255.255.240.0",
      family: "IPv4",
      mac: "00:15:5d:da:2d:46",
      internal: false,
      cidr: "172.24.160.1/20",
    },
    {
      address: "fe80::4887:bbbb:a178:973c",
      netmask: "ffff:ffff:ffff:ffff::",
      family: "IPv6",
      mac: "00:15:5d:da:2d:46",
      internal: false,
      cidr: "fe80::4887:bbbb:a178:973c/64",
    },
  ],
} as unknown as Record<string, NetworkInterfaceInfo[]>;

describe("desktop wake sender", () => {
  it("accepts unicast MACs and refuses zero, multicast and malformed ones", () => {
    expect(isValidWakeMac("AA:BB:CC:DD:EE:01")).toBe(true);
    expect(isValidWakeMac("00:00:00:00:00:00")).toBe(false);
    expect(isValidWakeMac("01:00:00:00:00:00")).toBe(false);
    expect(isValidWakeMac("AA:BB:CC:DD:EE")).toBe(false);
    expect(isValidWakeMac("nope")).toBe(false);
  });

  it("accepts private/link-local IPv4, limited broadcast and ff02::1 only", () => {
    expect(isAllowedWakeBroadcast("192.168.1.255")).toBe(true);
    expect(isAllowedWakeBroadcast("10.0.0.255")).toBe(true);
    expect(isAllowedWakeBroadcast("172.16.5.255")).toBe(true);
    expect(isAllowedWakeBroadcast("169.254.255.255")).toBe(true);
    expect(isAllowedWakeBroadcast("255.255.255.255")).toBe(true);
    expect(isAllowedWakeDestination(IPV6_ALL_NODES_MULTICAST)).toBe(true);
    expect(isAllowedWakeDestination("8.8.8.8")).toBe(false);
    expect(isAllowedWakeDestination("ff02::2")).toBe(false);
    expect(isAllowedWakeDestination("not-an-ip")).toBe(false);
  });

  it("builds the 102-byte magic packet", () => {
    const packet = buildWakePacket("AA:BB:CC:DD:EE:01");
    expect(packet).toHaveLength(102);
    expect([...packet.subarray(0, 6)]).toEqual([255, 255, 255, 255, 255, 255]);
    expect([...packet.subarray(6, 12)]).toEqual([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0x01]);
    expect([...packet.subarray(96, 102)]).toEqual([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0x01]);
  });

  it("expands host destinations to sender broadcasts, limited broadcast and per-interface IPv6", () => {
    expect(localDirectedBroadcasts(interfaces)).toEqual(["10.0.0.255", "172.24.175.255"]);
    expect(localIpv6Interfaces(interfaces)).toEqual(["fe80::4887:bbbb:a178:973c"]);
    const plan = planWakeDestinations(
      { mac: "AA:BB:CC:DD:EE:01", destinations: ["10.0.0.255", "10.0.0.3"] },
      interfaces,
    );
    expect(plan.ipv4).toEqual(["10.0.0.255", "10.0.0.3", GLOBAL_WAKE_BROADCAST, "172.24.175.255"]);
    expect(plan.ipv6Interfaces).toEqual(["fe80::4887:bbbb:a178:973c"]);
  });

  it("refuses an invalid destination before opening a socket", async () => {
    await expect(
      sendWakePacket({ mac: "00:00:00:00:00:00", broadcast: "192.168.1.255" }, interfaces),
    ).rejects.toThrow(WAKE_TARGET_ERROR);
    await expect(
      sendWakePacket({ mac: "AA:BB:CC:DD:EE:01", destinations: ["8.8.8.8"] }, interfaces),
    ).rejects.toThrow(WAKE_TARGET_ERROR);
  });

  it("sends every destination across the fixed ports and closes the socket", async () => {
    const send = vi.fn(
      (
        _packet: Uint8Array,
        _offset: number,
        _length: number,
        _port: number,
        _destination: string,
        done: (error: Error | null) => void,
      ) => done(null),
    );
    const close = vi.fn();
    vi.mocked(createSocket).mockReturnValue({
      once: vi.fn(),
      bind: (ready: () => void) => ready(),
      setBroadcast: vi.fn(),
      setMulticastInterface: vi.fn(),
      setMulticastTTL: vi.fn(),
      send,
      close,
    } as unknown as ReturnType<typeof createSocket>);

    await sendWakePacket(
      { mac: "AA:BB:CC:DD:EE:01", destinations: ["10.0.0.255", "10.0.0.3"] },
      interfaces,
    );

    const ipv4Calls = send.mock.calls.filter((call) => call[4] !== IPV6_ALL_NODES_MULTICAST);
    expect([...new Set(ipv4Calls.map((call) => call[4]))].sort()).toEqual([
      "10.0.0.255",
      "10.0.0.3",
      "172.24.175.255",
      GLOBAL_WAKE_BROADCAST,
    ]);
    expect(ipv4Calls).toHaveLength(4 * WAKE_PORTS.length);
    expect(send.mock.calls.filter((call) => call[4] === IPV6_ALL_NODES_MULTICAST)).toHaveLength(
      WAKE_PORTS.length,
    );
    for (const call of send.mock.calls) {
      expect(call[0]).toEqual(buildWakePacket("AA:BB:CC:DD:EE:01"));
      expect(call[1]).toBe(0);
      expect(call[2]).toBe(102);
      expect(WAKE_PORTS).toContain(call[3]);
    }
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("continues when one destination fails and rejects only when none went out", async () => {
    const send = vi.fn(
      (
        _packet: Uint8Array,
        _offset: number,
        _length: number,
        _port: number,
        destination: string,
        done: (error: Error | null) => void,
      ) => done(destination === "10.0.0.3" ? new Error("unreachable") : null),
    );
    vi.mocked(createSocket).mockReturnValue({
      once: vi.fn(),
      bind: (ready: () => void) => ready(),
      setBroadcast: vi.fn(),
      setMulticastInterface: vi.fn(),
      setMulticastTTL: vi.fn(),
      send,
      close: vi.fn(),
    } as unknown as ReturnType<typeof createSocket>);
    await expect(
      sendWakePacket({ mac: "AA:BB:CC:DD:EE:01", destinations: ["10.0.0.3"] }, interfaces),
    ).resolves.toBeUndefined();

    const allFail = vi.fn(
      (
        _packet: Uint8Array,
        _offset: number,
        _length: number,
        _port: number,
        _destination: string,
        done: (error: Error | null) => void,
      ) => done(new Error("unreachable")),
    );
    vi.mocked(createSocket).mockReturnValue({
      once: vi.fn(),
      bind: (ready: () => void) => ready(),
      setBroadcast: vi.fn(),
      setMulticastInterface: vi.fn(),
      setMulticastTTL: vi.fn(),
      send: allFail,
      close: vi.fn(),
    } as unknown as ReturnType<typeof createSocket>);
    await expect(
      sendWakePacket({ mac: "AA:BB:CC:DD:EE:01", destinations: ["10.0.0.3"] }, interfaces),
    ).rejects.toThrow(WAKE_SEND_ERROR);
  });
});
