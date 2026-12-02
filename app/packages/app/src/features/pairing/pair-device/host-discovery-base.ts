import type { HostPlatform } from "@getpaseo/protocol/host-directory";

export interface NearbyHost {
  name: string;
  baseUrl: string;
  transport: "http" | "https";
  platform?: HostPlatform;
}

export interface NearbyDiscoveryOptions {
  /**
   * Run a new scan even when a recent result is cached. The desktop bridge
   * ignores it: its passive browser always serves the freshest snapshot it saw.
   */
  force?: boolean;
}

function privateOctets(octets: number[]): boolean {
  if (
    octets.some((part) => part > 255) ||
    !(
      octets[0] === 10 ||
      (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
      (octets[0] === 192 && octets[1] === 168) ||
      (octets[0] === 169 && octets[1] === 254)
    )
  ) {
    return false;
  }
  return true;
}

/** Discovery is untrusted: accept only numeric private IPv4 endpoints. */
export function nearbyHosts(value: unknown): NearbyHost[] {
  if (!Array.isArray(value)) return [];
  const hosts = new Map<string, NearbyHost>();
  for (const item of value.slice(0, 32)) {
    if (!item || typeof item !== "object") continue;
    const { name, address, port, transport, platform } = item as Record<string, unknown>;
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 128 ||
      typeof address !== "string" ||
      !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address) ||
      !Number.isInteger(port) ||
      (port as number) < 1 ||
      (port as number) > 65535 ||
      (transport !== "http" && transport !== "https")
    ) {
      continue;
    }
    const octets = address.split(".").map(Number);
    if (!privateOctets(octets)) continue;
    const cleanName = [...name]
      .filter((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127)
      .join("")
      .trim();
    if (!cleanName) continue;
    const baseUrl = `${transport}://${octets.join(".")}:${port}`;
    if (!hosts.has(baseUrl))
      hosts.set(baseUrl, {
        name: cleanName,
        baseUrl,
        transport,
        ...(["macos", "windows", "linux"].includes(platform as string)
          ? { platform: platform as HostPlatform }
          : {}),
      });
  }
  return [...hosts.values()].sort((a, b) => a.name.localeCompare(b.name));
}
