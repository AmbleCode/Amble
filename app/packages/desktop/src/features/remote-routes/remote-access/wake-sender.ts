import { createSocket } from "node:dgram";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

/**
 * Electron Main-process Wake-on-LAN sender.
 *
 * The Node main process owns the UDP sockets and exposes this through the
 * `amble:remote-owner:sendWake` IPC method; the renderer cannot open a datagram
 * socket. Validation is repeated here because IPC input is untrusted: only a
 * unicast MAC and private/link-local IPv4 destinations, the limited broadcast, or
 * the link-local IPv6 all-nodes multicast pass. Each round also fans out to the
 * sending device's current interface broadcasts, which keeps the host side
 * bounded and the renderer unable to name arbitrary public destinations.
 */

/** Primary Wake-on-LAN port. Kept for callers that still import it. */
export const WAKE_BROADCAST_PORT = 9;
/** Fixed small set of standard Wake-on-LAN UDP ports. */
export const WAKE_PORTS = [9, 7] as const;
export const GLOBAL_WAKE_BROADCAST = "255.255.255.255";
export const IPV6_ALL_NODES_MULTICAST = "ff02::1";
export const MAX_WAKE_DESTINATIONS = 48;
export const WAKE_TARGET_ERROR = "WAKE_TARGET_INVALID";
export const WAKE_SEND_ERROR = "WAKE_SEND_FAILED";

export interface WakePacketTarget {
  readonly mac: string;
  readonly broadcast?: string;
  readonly destinations?: readonly string[];
}

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

const MAC_PATTERN = /^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/;
const ZERO_MAC_PATTERN = /^(?:00:){5}00$/i;

export function isValidWakeMac(value: string): boolean {
  if (!MAC_PATTERN.test(value) || ZERO_MAC_PATTERN.test(value)) return false;
  return (Number.parseInt(value.slice(0, 2), 16) & 1) === 0;
}

function parseIPv4(value: string): number[] | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  if (parts.some((part) => !/^\d{1,3}$/.test(part))) return null;
  const octets = parts.map(Number);
  if (octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return octets;
}

function isPrivateIPv4(value: string): boolean {
  const octets = parseIPv4(value);
  if (!octets) return false;
  const [a, b] = octets;
  if (a === undefined || b === undefined) return false;
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

/** Accepts private/link-local IPv4, the limited broadcast, and ff02::1 only. */
export function isAllowedWakeDestination(value: string): boolean {
  if (value === GLOBAL_WAKE_BROADCAST) return true;
  if (value.toLowerCase() === IPV6_ALL_NODES_MULTICAST) return true;
  return isPrivateIPv4(value);
}

/** Backwards-compatible name for the same destination check. */
export const isAllowedWakeBroadcast = isAllowedWakeDestination;

/** Six 0xFF bytes followed by the MAC repeated sixteen times. */
export function buildWakePacket(mac: string): Uint8Array {
  const bytes = mac.split(":").map((value) => Number.parseInt(value, 16));
  const packet = new Uint8Array(6 + 16 * 6);
  packet.fill(0xff, 0, 6);
  for (let index = 0; index < 16; index++) packet.set(bytes, 6 + index * 6);
  return packet;
}

function subnetBroadcast(address: string, netmask: string): string | null {
  const ip = parseIPv4(address);
  const mask = parseIPv4(netmask);
  if (!ip || !mask) return null;
  return ip.map((part, index) => (part | (255 ^ (mask[index] ?? 0))) >>> 0).join(".");
}

/** Directed broadcast for every up, non-loopback IPv4 interface on this device. */
export function localDirectedBroadcasts(interfaces: Interfaces = networkInterfaces()): string[] {
  const broadcasts: string[] = [];
  for (const addresses of Object.values(interfaces)) {
    for (const address of addresses ?? []) {
      if (address.internal || address.family !== "IPv4") continue;
      const broadcast = subnetBroadcast(address.address, address.netmask);
      if (broadcast === null || !isAllowedWakeDestination(broadcast)) continue;
      if (broadcast === GLOBAL_WAKE_BROADCAST) continue;
      if (!broadcasts.includes(broadcast)) broadcasts.push(broadcast);
    }
  }
  return broadcasts.sort();
}

/** Interface addresses usable to scope ff02::1 to each local interface. */
export function localIpv6Interfaces(interfaces: Interfaces = networkInterfaces()): string[] {
  const result: string[] = [];
  for (const addresses of Object.values(interfaces)) {
    const candidates = (addresses ?? []).filter(
      (address) => !address.internal && address.family === "IPv6",
    );
    const chosen =
      candidates.find((address) => address.address.toLowerCase().startsWith("fe80:")) ??
      candidates[0];
    if (chosen && !result.includes(chosen.address)) result.push(chosen.address);
  }
  return result.sort();
}

export interface WakeDestinationPlan {
  readonly ipv4: string[];
  readonly ipv6Interfaces: string[];
}

/** Validate and expand one target into bounded IPv4 and IPv6 destinations. */
export function planWakeDestinations(
  target: WakePacketTarget,
  interfaces: Interfaces = networkInterfaces(),
): WakeDestinationPlan {
  if (!isValidWakeMac(target.mac)) throw new Error(WAKE_TARGET_ERROR);
  const explicit = [
    ...(target.destinations ?? []),
    ...(target.broadcast === undefined ? [] : [target.broadcast]),
  ];
  if (explicit.length === 0 || explicit.length > 32) throw new Error(WAKE_TARGET_ERROR);
  const ipv4: string[] = [];
  const add = (value: string) => {
    if (!isAllowedWakeDestination(value)) throw new Error(WAKE_TARGET_ERROR);
    if (value.toLowerCase() === IPV6_ALL_NODES_MULTICAST) return;
    if (!ipv4.includes(value)) ipv4.push(value);
  };
  for (const destination of explicit) add(destination);
  if (!ipv4.includes(GLOBAL_WAKE_BROADCAST)) ipv4.push(GLOBAL_WAKE_BROADCAST);
  for (const broadcast of localDirectedBroadcasts(interfaces)) {
    if (!ipv4.includes(broadcast)) ipv4.push(broadcast);
  }
  return {
    ipv4: ipv4.slice(0, MAX_WAKE_DESTINATIONS),
    ipv6Interfaces: localIpv6Interfaces(interfaces),
  };
}

function sendIPv4Wake(packet: Uint8Array, destinations: readonly string[]): Promise<number> {
  return new Promise<number>((resolve) => {
    if (destinations.length === 0) {
      resolve(0);
      return;
    }
    const queue: Array<{ destination: string; port: number }> = [];
    for (const destination of destinations) {
      for (const port of WAKE_PORTS) queue.push({ destination, port });
    }
    let socket: ReturnType<typeof createSocket>;
    try {
      socket = createSocket("udp4");
    } catch {
      resolve(0);
      return;
    }
    let finished = false;
    let sent = 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      try {
        socket.close();
      } catch {
        // already closed
      }
      resolve(sent);
    };
    socket.once("error", finish);
    const sendNext = () => {
      if (finished) return;
      const next = queue.shift();
      if (!next) {
        finish();
        return;
      }
      try {
        socket.send(
          packet,
          0,
          packet.length,
          next.port,
          next.destination,
          (error: Error | null) => {
            if (error) {
              sendNext();
              return;
            }
            sent += 1;
            sendNext();
          },
        );
      } catch {
        sendNext();
      }
    };
    try {
      socket.bind(() => {
        try {
          socket.setBroadcast(true);
        } catch {
          finish();
          return;
        }
        sendNext();
      });
    } catch {
      finish();
    }
  });
}

function sendIPv6Wake(packet: Uint8Array, interfaces: readonly string[]): Promise<number> {
  let totalSent = 0;
  let chain = Promise.resolve();
  for (const interfaceAddress of interfaces) {
    chain = chain.then(
      () =>
        new Promise<void>((resolve) => {
          let socket: ReturnType<typeof createSocket>;
          try {
            socket = createSocket("udp6");
          } catch {
            resolve();
            return;
          }
          let finished = false;
          let index = 0;
          const finish = () => {
            if (finished) return;
            finished = true;
            try {
              socket.close();
            } catch {
              // already closed
            }
            resolve();
          };
          socket.once("error", finish);
          const sendNext = () => {
            if (finished) return;
            if (index >= WAKE_PORTS.length) {
              finish();
              return;
            }
            const port = WAKE_PORTS[index++];
            try {
              socket.send(
                packet,
                0,
                packet.length,
                port,
                IPV6_ALL_NODES_MULTICAST,
                (error: Error | null) => {
                  if (!error) totalSent += 1;
                  sendNext();
                },
              );
            } catch {
              sendNext();
            }
          };
          try {
            socket.bind(() => {
              try {
                socket.setMulticastInterface(interfaceAddress);
                socket.setMulticastTTL(1);
              } catch {
                finish();
                return;
              }
              sendNext();
            });
          } catch {
            finish();
          }
        }),
    );
  }
  return chain.then(() => totalSent);
}

export async function sendWakePacket(
  target: WakePacketTarget,
  interfaces: Interfaces = networkInterfaces(),
): Promise<void> {
  const plan = planWakeDestinations(target, interfaces);
  const packet = buildWakePacket(target.mac);
  const ipv4Sent = await sendIPv4Wake(packet, plan.ipv4);
  const ipv6Sent = await sendIPv6Wake(packet, plan.ipv6Interfaces);
  if (ipv4Sent + ipv6Sent === 0) throw new Error(WAKE_SEND_ERROR);
}
