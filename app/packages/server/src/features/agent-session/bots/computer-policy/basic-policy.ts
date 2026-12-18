/**
 * The BASIC computer policy: what "this Bot has no saved computer policy" means (ADR-0250).
 *
 * It is not default-deny. A Bot can still browse the public web, and its own computer's loopback
 * dev servers, exactly as before. It cannot, until the owner saves a policy that says otherwise:
 * - reach other computers: private LAN ranges, link-local and cloud-metadata addresses, carrier
 *   NAT, `.local` / `.internal` style names and single-label intranet names;
 * - reach the Amble daemon itself over loopback (protected ports);
 * - run a hostless `command` or `upload` anywhere (no outbound posting from the computer).
 *
 * The private-address list follows common URL-safety defaults.
 * The check is on the address the URL names, plus every redirect hop. A public name that resolves
 * to a private address is not caught (no DNS lookup here); that is disclosed in the ADR.
 *
 * Saved policies are never touched: a stored policy fully replaces this one.
 */
import { DEFAULT_DAEMON_PORT } from "@getpaseo/protocol/daemon-endpoints";
import type { ComputerPolicy } from "./evaluator.js";

export type AddressClass = "public" | "loopback" | "private";

/**
 * Loopback ports that are never reachable under BASIC: the Amble daemon API, and 6767, where a
 * foundation or older Amble daemon listens.
 */
export const DEFAULT_PROTECTED_LOOPBACK_PORTS: readonly number[] = [DEFAULT_DAEMON_PORT, 6767];

const NAME_SUFFIXES = [".local", ".internal", ".lan", ".localdomain", ".home.arpa", ".intranet"];

/** Private IPv4 blocks as [first octet, second octet low, second octet high]. */
const PRIVATE_V4_BLOCKS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 255],
  [10, 0, 255],
  [169, 254, 254],
  [172, 16, 31],
  [192, 168, 168],
  [100, 64, 127],
  [198, 18, 19],
];

function classifyIpv4(octets: readonly number[]): AddressClass {
  const [a = 0, b = 0, c = 0] = octets;
  if (a === 127) return "loopback";
  if (a >= 224 || (a === 192 && b === 0 && c === 0)) return "private";
  const inBlock = PRIVATE_V4_BLOCKS.some(
    ([first, low, high]) => a === first && b >= low && b <= high,
  );
  return inBlock ? "private" : "public";
}

function expandIpv6(text: string): number[] | null {
  const halves = text.split("::");
  const parse = (part: string): number[] | null => {
    const pieces = part === "" ? [] : part.split(":");
    const groups = pieces.map((piece) =>
      /^[0-9a-f]{1,4}$/.test(piece) ? parseInt(piece, 16) : -1,
    );
    return groups.includes(-1) ? null : groups;
  };
  const head = halves.length <= 2 ? parse(halves[0] ?? "") : null;
  const tail = halves.length === 2 ? parse(halves[1] ?? "") : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const fill = 8 - head.length - tail.length;
  return fill < 1 ? null : [...head, ...Array.from({ length: fill }, () => 0), ...tail];
}

const embeddedV4 = (high: number, low: number): AddressClass =>
  classifyIpv4([high >> 8, high & 255, low >> 8, low & 255]);

function classifyIpv6(text: string): AddressClass {
  const groups = expandIpv6(text);
  // An address that cannot be understood is treated as another computer.
  if (!groups) return "private";
  const zeros = (from: number, to: number) => groups.slice(from, to).every((group) => group === 0);
  const [first = 0, , , , , sixth = 0, high = 0, low = 0] = groups;
  // ::1 is loopback; :: and ::a.b (0.0.x.x) are not a usable address.
  if (zeros(0, 7)) return low === 1 ? "loopback" : "private";
  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible forms judge the address they wrap.
  if (zeros(0, 5) && sixth === 0xffff) return embeddedV4(high, low);
  if (zeros(0, 6)) return embeddedV4(high, low);
  // NAT64 (64:ff9b::/96, and the local-use 64:ff9b:1::/48) wraps an IPv4 address too.
  if (first === 0x64 && groups[1] === 0xff9b) {
    if (zeros(2, 6)) return embeddedV4(high, low);
    if (groups[2] === 1) return "private";
  }
  const unique = (first & 0xfe00) === 0xfc00;
  const linkLocal = (first & 0xffc0) === 0xfe80;
  const multicast = (first & 0xff00) === 0xff00;
  return unique || linkLocal || multicast ? "private" : "public";
}

/** `host` is a WHATWG-normalized hostname (IPv6 keeps its brackets). */
export function classifyHost(host: string): AddressClass {
  const name = host.toLowerCase().replace(/\.$/, "");
  if (name.startsWith("[") && name.endsWith("]")) return classifyIpv6(name.slice(1, -1));
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(name);
  if (ipv4) return classifyIpv4(ipv4.slice(1).map(Number));
  if (name === "localhost" || name.endsWith(".localhost")) return "loopback";
  if (NAME_SUFFIXES.some((suffix) => name.endsWith(suffix))) return "private";
  // A single label ("nas", "router") only resolves on a local network.
  if (!name.includes(".")) return "private";
  return "public";
}

/**
 * The IPv4 address a normalized host names, including the IPv6 forms that wrap one:
 * IPv4-mapped (`::ffff:a.b.c.d`), IPv4-compatible (`::a.b.c.d`) and NAT64 (`64:ff9b::/96`, `64:ff9b:1::/48`).
 * Null for any other host. Used by the metadata floor, not by policy matching.
 */
export function hostIpv4(host: string): [number, number, number, number] | null {
  const name = host.toLowerCase().replace(/\.$/, "");
  if (name.startsWith("[") && name.endsWith("]")) {
    const groups = expandIpv6(name.slice(1, -1));
    if (!groups) return null;
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = groups;
    const zeros = a === 0 && b === 0 && c === 0 && d === 0 && e === 0;
    if (zeros && f === 0xffff) return [g >> 8, g & 255, h >> 8, h & 255];
    if (zeros && f === 0) return [g >> 8, g & 255, h >> 8, h & 255];
    if (a === 0x64 && b === 0xff9b && (c === 1 || (c === 0 && d === 0 && e === 0 && f === 0)))
      return [g >> 8, g & 255, h >> 8, h & 255];
    return null;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(name);
  if (!ipv4) return null;
  const octets = ipv4.slice(1).map(Number);
  return octets.some((part) => part > 255) ? null : (octets as [number, number, number, number]);
}

/**
 * Cloud instance-metadata and account-credential endpoints (ADR-0160). These are never allowed
 * to a Bot, whatever any rule, standing answer, card or reviewer says. Exact addresses and names
 * only; a name that merely resolves elsewhere is not caught without a DNS lookup (disclosed).
 */
const METADATA_V4 = new Set([
  "169.254.169.254",
  "169.254.170.2",
  "169.254.0.23",
  "100.100.100.200",
  "192.0.0.192",
  "168.63.129.16",
]);
const METADATA_NAMES = new Set([
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "instance-data.ec2.internal",
  "metadata.tencentyun.com",
]);
/** AWS IMDS over IPv6. */
const METADATA_V6 = new Set(["fd00:ec2::254"]);

export function isMetadataHost(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, "");
  if (METADATA_NAMES.has(name)) return true;
  const ipv4 = hostIpv4(name);
  if (ipv4) return METADATA_V4.has(ipv4.join("."));
  return name.startsWith("[") && name.endsWith("]") && METADATA_V6.has(name.slice(1, -1));
}

/** True when BASIC refuses this target: another computer, or a protected loopback port. */
export function basicRefusesTarget(
  host: string,
  port: string,
  protectedPorts: readonly number[],
): boolean {
  const kind = classifyHost(host);
  if (kind === "public") return false;
  if (kind === "private") return true;
  return protectedPorts.includes(Number(port));
}

/** The effective policy for a Bot with nothing saved. Revision 0, exactly like "no policy yet". */
export function basicComputerPolicy(
  protectedLoopbackPorts: readonly number[] = DEFAULT_PROTECTED_LOOPBACK_PORTS,
): ComputerPolicy {
  return {
    revision: 0,
    rules: [{ effect: "deny", kinds: ["command", "upload"], pattern: "*" }],
    basic: { protectedLoopbackPorts: [...protectedLoopbackPorts] },
  };
}
