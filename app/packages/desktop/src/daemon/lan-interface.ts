import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

type InterfaceTable = NodeJS.Dict<NetworkInterfaceInfo[]>;

function ipv4(value: string): number[] | undefined {
  const parts = value.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return undefined;
  const bytes = parts.map(Number);
  return bytes.every((part) => part >= 0 && part <= 255) ? bytes : undefined;
}

function isPrivate(bytes: number[]): boolean {
  return (
    bytes[0] === 10 ||
    (bytes[0] === 172 && bytes[1]! >= 16 && bytes[1]! <= 31) ||
    (bytes[0] === 192 && bytes[1] === 168)
  );
}

function subnetPrefix(mask: number[]): number | undefined {
  let prefix = 0;
  let sawZero = false;
  for (const byte of mask) {
    for (let bit = 7; bit >= 0; bit -= 1) {
      if (byte & (1 << bit)) {
        if (sawZero) return undefined;
        prefix += 1;
      } else sawZero = true;
    }
  }
  return prefix >= 8 ? prefix : undefined;
}

function matchingPrefix(address: string, netmask: string, destination: string): number | undefined {
  const local = ipv4(address);
  const mask = ipv4(netmask);
  const target = ipv4(destination);
  if (!local || !mask || !target || !isPrivate(local) || !isPrivate(target)) return undefined;
  const prefix = subnetPrefix(mask);
  if (prefix === undefined) return undefined;
  return local.every((part, index) => (part & mask[index]!) === (target[index]! & mask[index]!))
    ? prefix
    : undefined;
}

/** Select an attached private IPv4 source without allowing an overlay to win. */
export function selectLanSourceAddress(
  destination: string,
  interfaces: InterfaceTable = networkInterfaces(),
): string | undefined {
  const target = ipv4(destination);
  if (!target || !isPrivate(target)) return undefined;
  const matches: Array<{ address: string; prefix: number }> = [];
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      const prefix = matchingPrefix(entry.address, entry.netmask, destination);
      if (prefix !== undefined) matches.push({ address: entry.address, prefix });
    }
  }
  if (!matches.length) return undefined;
  const mostSpecific = Math.max(...matches.map((match) => match.prefix));
  const addresses = [
    ...new Set(matches.filter((match) => match.prefix === mostSpecific).map((m) => m.address)),
  ];
  return addresses.length === 1 ? addresses[0] : undefined;
}
