import { EventEmitter } from "node:events";
import type { NetworkInterfaceInfo } from "node:os";
import { afterEach, expect, it, vi } from "vitest";

// Isolate multicast from the machine's firewall and other running mDNS users.
const { createSocket } = vi.hoisted(() => ({ createSocket: vi.fn() }));
vi.mock("node:dgram", () => ({ createSocket }));
import {
  closeNearbyBrowser,
  discoverNearbyHosts,
  startNearbyBrowser,
  stopNearbyDiscovery,
  subscribeNearbyHosts,
} from "./lan-discovery.js";

afterEach(() => {
  closeNearbyBrowser();
  vi.useRealTimers();
  vi.clearAllMocks();
});

function interfaceEntry(address: string): NetworkInterfaceInfo {
  return {
    address,
    netmask: "255.255.255.0",
    family: "IPv4",
    mac: "00:00:00:00:00:00",
    internal: false,
    cidr: `${address}/24`,
  };
}

function fakeSocket() {
  return Object.assign(new EventEmitter(), {
    bind: vi.fn((_port: number, ready: () => void) => ready()),
    addMembership: vi.fn(),
    setMulticastInterface: vi.fn(),
    setMulticastTTL: vi.fn(),
    send: vi.fn(),
    close: vi.fn(),
  });
}

function dnsName(value: string): Buffer {
  return Buffer.concat([
    ...value.split(".").map((label) => {
      const bytes = Buffer.from(label);
      return Buffer.concat([Buffer.from([bytes.length]), bytes]);
    }),
    Buffer.from([0]),
  ]);
}

function dnsRecord(owner: string, type: number, data: Buffer): Buffer {
  const header = Buffer.alloc(10);
  header.writeUInt16BE(type, 0);
  header.writeUInt16BE(1, 2);
  header.writeUInt32BE(120, 4);
  header.writeUInt16BE(data.length, 8);
  return Buffer.concat([dnsName(owner), header, data]);
}

function discoveryAnswer(address: string, port: number): Buffer {
  const instance = "Amble-0123456789ab._originai._tcp.local";
  const host = "amble-0123456789ab.local";
  const srv = Buffer.alloc(6);
  srv.writeUInt16BE(port, 4);
  const txt = Buffer.concat([
    Buffer.from([3]),
    Buffer.from("v=1"),
    Buffer.from([14]),
    Buffer.from("transport=http"),
    Buffer.from(["name=Amble test".length]),
    Buffer.from("name=Amble test"),
  ]);
  const records = [
    dnsRecord("_originai._tcp.local", 12, dnsName(instance)),
    dnsRecord(instance, 33, Buffer.concat([srv, dnsName(host)])),
    dnsRecord(instance, 16, txt),
    dnsRecord(host, 1, Buffer.from(address.split(".").map(Number))),
  ];
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x8400, 2);
  header.writeUInt16BE(records.length, 6);
  return Buffer.concat([header, ...records]);
}

const wiredInterfaces = {
  Ethernet: [interfaceEntry("192.168.1.10")],
  "Wi-Fi": [interfaceEntry("192.168.1.20")],
};
const foundHost = { name: "Amble test", address: "192.168.1.30", port: 6777, transport: "http" };

it("queries both adapters when real asynchronous binds finish in either order", async () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const sockets = [fakeSocket(), fakeSocket()];
    const ready: Array<() => void> = [];
    sockets.forEach((socket, index) => {
      socket.bind.mockImplementation((_port, callback) => {
        ready[index] = callback;
      });
      createSocket.mockReturnValueOnce(socket);
    });
    const result = discoverNearbyHosts(wiredInterfaces);
    for (const index of order) {
      ready[index]!();
      expect(sockets[index]!.send).toHaveBeenCalledExactlyOnceWith(
        expect.any(Buffer),
        5353,
        "224.0.0.251",
      );
    }
    closeNearbyBrowser();
    await result;
  }
});

it("warms discovery at startup without waiting for the next unsolicited announcement", () => {
  const socket = fakeSocket();
  createSocket.mockReturnValueOnce(socket);
  startNearbyBrowser({ Ethernet: [interfaceEntry("192.168.1.10")] });
  expect(socket.send).toHaveBeenCalledWith(expect.any(Buffer), 5353, "224.0.0.251");
});

it("retries a lost query while the picker is open and stops querying when it closes", async () => {
  vi.useFakeTimers();
  const socket = fakeSocket();
  createSocket.mockReturnValueOnce(socket);
  const updates = vi.fn();
  const unsubscribe = subscribeNearbyHosts(updates, {
    Ethernet: [interfaceEntry("192.168.1.10")],
  });
  socket.send.mockClear();
  socket.send.mockImplementation(() => {
    socket.emit("message", discoveryAnswer("192.168.1.30", 6777));
  });
  await vi.advanceTimersByTimeAsync(2000);
  expect(updates).toHaveBeenLastCalledWith([foundHost]);
  expect(socket.send).toHaveBeenCalledOnce();
  unsubscribe();
  await vi.advanceTimersByTimeAsync(6000);
  expect(socket.send).toHaveBeenCalledOnce();
});

it("cancels active scan retries and ignores packets from a closed browser", async () => {
  vi.useFakeTimers();
  const socket = fakeSocket();
  createSocket.mockReturnValueOnce(socket);
  const pending = discoverNearbyHosts({ Ethernet: [interfaceEntry("192.168.1.10")] });
  stopNearbyDiscovery();
  await expect(pending).resolves.toEqual([]);
  socket.send.mockClear();
  await vi.advanceTimersByTimeAsync(6000);
  expect(socket.send).not.toHaveBeenCalled();
  const updates = vi.fn();
  const unsubscribe = subscribeNearbyHosts(updates);
  closeNearbyBrowser();
  updates.mockClear();
  socket.emit("message", discoveryAnswer("192.168.1.30", 6777));
  unsubscribe();
  expect(updates).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it("queries every local IPv4 interface, collects answers, and keeps the browser warm", async () => {
  vi.useFakeTimers();
  const wired = fakeSocket();
  const wireless = fakeSocket();
  createSocket.mockReturnValueOnce(wired).mockReturnValueOnce(wireless);
  const result = discoverNearbyHosts(wiredInterfaces);
  expect(createSocket).toHaveBeenCalledTimes(2);
  expect(createSocket).toHaveBeenCalledWith({ type: "udp4", reuseAddr: true });
  for (const [socket, address] of [
    [wired, "192.168.1.10"],
    [wireless, "192.168.1.20"],
  ] as const) {
    expect(socket.bind).toHaveBeenCalledWith(5353, expect.any(Function));
    expect(socket.addMembership).toHaveBeenCalledWith("224.0.0.251", address);
    expect(socket.setMulticastInterface).toHaveBeenCalledWith(address);
    expect(socket.send).toHaveBeenCalledWith(expect.any(Buffer), 5353, "224.0.0.251");
  }
  wireless.emit("message", discoveryAnswer("192.168.1.30", 6777));
  await vi.advanceTimersByTimeAsync(6000);
  await expect(result).resolves.toEqual([foundHost]);
  // Searches stop, the passive browser does not: it serves the next search.
  expect(wired.close).not.toHaveBeenCalled();
  expect(wireless.close).not.toHaveBeenCalled();
  closeNearbyBrowser();
  expect(wired.close).toHaveBeenCalledTimes(1);
  expect(wireless.close).toHaveBeenCalledTimes(1);
});

it("never reports this machine's own daemon as a nearby host", async () => {
  vi.useFakeTimers();
  const socket = fakeSocket();
  createSocket.mockReturnValueOnce(socket);
  const result = discoverNearbyHosts({ Ethernet: [interfaceEntry("192.168.1.10")] });
  socket.emit("message", discoveryAnswer("192.168.1.10", 6777));
  await vi.advanceTimersByTimeAsync(6000);
  await expect(result).resolves.toEqual([]);
});

it("streams resolved hosts before the deadline and answers a warm scan from cache", async () => {
  vi.useFakeTimers();
  const socket = fakeSocket();
  createSocket.mockReturnValue(socket);
  const updates: unknown[][] = [];
  const unsubscribe = subscribeNearbyHosts((hosts) => updates.push(hosts), {
    Ethernet: [interfaceEntry("192.168.1.10")],
  });
  expect(updates).toEqual([[]]);
  socket.emit("message", discoveryAnswer("192.168.1.30", 6777));
  expect(updates.at(-1)).toEqual([foundHost]);
  await expect(
    discoverNearbyHosts({ Ethernet: [interfaceEntry("192.168.1.10")] }),
  ).resolves.toEqual([foundHost]);
  unsubscribe();
});

it("drops cached hosts that were not re-announced within the advertised TTL", async () => {
  vi.useFakeTimers();
  const socket = fakeSocket();
  createSocket.mockReturnValue(socket);
  const updates: unknown[][] = [];
  const unsubscribe = subscribeNearbyHosts((hosts) => updates.push(hosts), {
    Ethernet: [interfaceEntry("192.168.1.10")],
  });
  socket.emit("message", discoveryAnswer("192.168.1.30", 6777));
  expect(updates.at(-1)).toEqual([foundHost]);
  await vi.advanceTimersByTimeAsync(136_000);
  expect(updates.at(-1)).toEqual([]);
  unsubscribe();
});

it("keeps scanning through the remaining interfaces when one cannot join", async () => {
  vi.useFakeTimers();
  const blocked = fakeSocket();
  const wireless = fakeSocket();
  blocked.addMembership.mockImplementation(() => {
    throw new Error("multicast unavailable");
  });
  createSocket.mockReturnValueOnce(blocked).mockReturnValueOnce(wireless);
  const result = discoverNearbyHosts(wiredInterfaces);
  expect(blocked.close).toHaveBeenCalledTimes(1);
  expect(wireless.addMembership).toHaveBeenCalledWith("224.0.0.251", "192.168.1.20");
  wireless.emit("message", discoveryAnswer("192.168.1.30", 6777));
  await vi.advanceTimersByTimeAsync(6000);
  await expect(result).resolves.toEqual([foundHost]);
  expect(wireless.close).not.toHaveBeenCalled();
});

it("reports a blocked scan and retries failed interfaces on the next search", async () => {
  const wired = fakeSocket();
  const wireless = fakeSocket();
  createSocket.mockReturnValueOnce(wired).mockReturnValueOnce(wireless);
  const result = discoverNearbyHosts(wiredInterfaces);
  const rejection = expect(result).rejects.toThrow("NET_DISCOVERY_BLOCKED");
  wired.emit("error", new Error("bind failed"));
  wireless.emit("error", new Error("bind failed"));
  await rejection;
  expect(wired.close).toHaveBeenCalledTimes(1);
  expect(wireless.close).toHaveBeenCalledTimes(1);

  vi.useFakeTimers();
  const retried = fakeSocket();
  const alsoRetried = fakeSocket();
  createSocket.mockReturnValueOnce(retried).mockReturnValueOnce(alsoRetried);
  const second = discoverNearbyHosts(wiredInterfaces);
  expect(createSocket).toHaveBeenCalledTimes(4);
  retried.emit("message", discoveryAnswer("192.168.1.30", 6777));
  await vi.advanceTimersByTimeAsync(6000);
  await expect(second).resolves.toEqual([
    { name: "Amble test", address: "192.168.1.30", port: 6777, transport: "http" },
  ]);
});
