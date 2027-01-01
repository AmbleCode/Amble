import { isIP } from "node:net";
import {
  isPublicPageAddress,
  publicPageWait,
  PublicPageError,
  type PublicPageResolver,
} from "../../../integrations/public-pages/index.js";

export type McpNetworkErrorCode =
  | "MCP_NETWORK_INVALID_URL"
  | "MCP_NETWORK_DENIED"
  | "MCP_NETWORK_REDIRECT_DENIED"
  | "MCP_NETWORK_UNAVAILABLE"
  | "MCP_NETWORK_CANCELLED";

export class McpNetworkError extends Error {
  constructor(readonly code: McpNetworkErrorCode) {
    super(code);
    this.name = "McpNetworkError";
  }
}

export interface McpNetworkPolicy {
  /**
   * Explicitly authorized private/local targets, as `host` or `host:port` (lower case, IPv6
   * without brackets). Empty by default. An entry admits that host (and its resolved
   * addresses) only; it is never a wildcard and is not inferred from a URL.
   */
  readonly allowedPrivateHosts?: readonly string[];
  /**
   * URLs the owner configured for this connection. A request to exactly one of these host:port
   * pairs is admitted implicitly, but only to addresses of the configured host's class (a
   * public name must stay public; a loopback/LAN host may resolve only to loopback/LAN).
   * Redirects to any other host:port fall back to the normal policy.
   */
  readonly configuredUrls?: readonly string[];
  readonly resolver?: McpNameResolver;
  /** Amble permissions off: any http(s) address is reached, private and metadata ones included. */
  readonly unrestricted?: boolean;
}

/**
 * Resolves a host name. `allFamilies` is false for a name judged by the public-address policy,
 * which classifies IPv4 only; the default resolver then asks for IPv4 answers alone, as the
 * public-pages reader does, so a vendor that also publishes IPv6 answers is not denied.
 */
export type McpNameResolver = (
  hostname: string,
  options: { readonly allFamilies: boolean },
) => ReturnType<PublicPageResolver>;

export interface McpAdmittedTarget {
  readonly url: URL;
  readonly address: string;
  readonly family: 4 | 6;
  /** True when admitted by the explicit allowlist rather than the public-address policy. */
  readonly explicit: boolean;
}

const BLOCKED_NAMES = /(?:^|\.)(localhost|local|internal|home|lan|invalid|test|example)$/;

function bareHost(url: URL): string {
  return url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
}

function defaultPort(url: URL): string {
  return url.port || (url.protocol === "https:" ? "443" : "80");
}

function isExplicit(url: URL, policy: McpNetworkPolicy): boolean {
  const host = bareHost(url);
  const hostPort = `${host}:${defaultPort(url)}`;
  return (policy.allowedPrivateHosts ?? []).some((entry) => {
    const normalized = entry.toLowerCase();
    return normalized === host || normalized === hostPort;
  });
}

/** IPv4-mapped IPv6 (::ffff:a.b.c.d) is judged by its embedded IPv4 address. */
function embeddedIpv4(address: string): string | undefined {
  const dotted = /^(?:0{0,4}:){0,5}ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (dotted) return dotted[1];
  // WHATWG URL rewrites the dotted form to hex groups (::ffff:a9fe:a9fe).
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(normalizeV6(address));
  if (!hex) return undefined;
  const high = parseInt(hex[1]!, 16);
  const low = parseInt(hex[2]!, 16);
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
}

function rejectInvalid(): never {
  throw new McpNetworkError("MCP_NETWORK_INVALID_URL");
}

/**
 * Decide whether an MCP-originated request may reach `input` and return the single address the
 * connection must be pinned to. Every address a name resolves to must pass; one private answer
 * among public ones denies the request (DNS-rebinding mixes). No second lookup is permitted.
 */
export async function admitMcpUrl(
  input: string | URL,
  signal: AbortSignal,
  policy: McpNetworkPolicy = {},
): Promise<McpAdmittedTarget> {
  let url: URL;
  try {
    url = new URL(String(input));
  } catch {
    return rejectInvalid();
  }
  if (!["http:", "https:"].includes(url.protocol)) return rejectInvalid();
  if (url.username || url.password) return rejectInvalid();
  url.hash = "";
  const host = bareHost(url);
  const configuredClass = configuredClassFor(url, policy);
  const listed = isExplicit(url, policy);
  const explicit = listed || configuredClass === "private" || policy.unrestricted === true;
  const literal = isIP(host);

  if (
    !explicit &&
    !configuredClass &&
    !literal &&
    (!host.includes(".") || BLOCKED_NAMES.test(host))
  )
    throw new McpNetworkError("MCP_NETWORK_DENIED");

  let addresses: readonly string[];
  if (literal) {
    addresses = [host];
  } else {
    try {
      addresses = await resolveNames(host, signal, policy.resolver, explicit);
    } catch (error) {
      if (error instanceof McpNetworkError) throw error;
      throw new McpNetworkError(
        signal.aborted ? "MCP_NETWORK_CANCELLED" : "MCP_NETWORK_UNAVAILABLE",
      );
    }
  }
  if (!addresses.length || addresses.length > 64) throw new McpNetworkError("MCP_NETWORK_DENIED");
  // An explicit allowlist entry admits any non-metadata address; a configured private host only
  // its own class.
  const denied = (address: string): boolean => {
    const v4 = isIP(address) === 6 ? embeddedIpv4(address) : address;
    if (isMetadataAddress(address) || (v4 && isMetadataAddress(v4))) return true;
    const privateOk = explicit && isPrivateClass(v4 ?? address);
    const publicOk = !!v4 && isPublicPageAddress(v4) && configuredClass !== "private";
    return !(listed || privateOk || publicOk);
  };
  if (!policy.unrestricted && addresses.some(denied))
    throw new McpNetworkError("MCP_NETWORK_DENIED");
  const address = addresses[0]!;
  return {
    url,
    address,
    family: isIP(address) === 6 ? 6 : 4,
    explicit: explicit || configuredClass === "public",
  };
}

async function resolveNames(
  host: string,
  signal: AbortSignal,
  resolver: McpNameResolver | undefined,
  allFamilies: boolean,
): Promise<readonly string[]> {
  // Reuse the public-pages wait: abort cancels the wait, never the lookup, so a late answer
  // cannot start a request.
  try {
    return await publicPageWait((resolver ?? defaultResolve)(host, { allFamilies }), signal);
  } catch (error) {
    if (error instanceof PublicPageError && error.code === "BOT_RESEARCH_CANCELLED")
      throw new McpNetworkError("MCP_NETWORK_CANCELLED");
    throw error;
  }
}

async function defaultResolve(
  host: string,
  options: { readonly allFamilies: boolean },
): Promise<readonly string[]> {
  const { lookup } = await import("node:dns/promises");
  // An explicit or configured private host keeps every family, so loopback and unique-local
  // IPv6 still resolve. Every answer returned is still checked and the request is pinned to one.
  const rows = options.allFamilies
    ? await lookup(host, { all: true, verbatim: true })
    : await lookup(host, { family: 4, all: true, verbatim: true });
  return rows.map((row) => row.address);
}

type HostClass = "public" | "private";

function normalizeV6(address: string): string {
  try {
    return new URL(`http://[${address}]/`).hostname.replace(/^\[|\]$/g, "");
  } catch {
    return address.toLowerCase();
  }
}

/** Link-local and cloud metadata endpoints: never admitted, even when configured or listed. */
function isMetadataAddress(address: string): boolean {
  if (isIP(address) === 4) return address.startsWith("169.254.");
  if (isIP(address) !== 6) return false;
  const v6 = normalizeV6(address);
  return /^fe[89ab][0-9a-f]:/.test(v6) || v6 === "fd00:ec2::254";
}

/** Loopback, RFC1918, CGNAT and unique-local addresses. */
function isPrivateClass(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b! >= 16 && b! <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b! >= 64 && b! <= 127)
    );
  }
  if (isIP(address) !== 6) return false;
  const v6 = normalizeV6(address);
  return v6 === "::1" || /^f[cd][0-9a-f]{2}:/.test(v6);
}

function configuredClassFor(url: URL, policy: McpNetworkPolicy): HostClass | undefined {
  const host = bareHost(url);
  for (const configured of policy.configuredUrls ?? []) {
    let base: URL;
    try {
      base = new URL(configured);
    } catch {
      continue;
    }
    if (
      bareHost(base) !== host ||
      base.protocol !== url.protocol ||
      defaultPort(base) !== defaultPort(url)
    )
      continue;
    if (isIP(host)) {
      if (isMetadataAddress(host)) return undefined;
      const v4 = isIP(host) === 6 ? embeddedIpv4(host) : host;
      return isPrivateClass(v4 ?? host)
        ? "private"
        : v4 && isPublicPageAddress(v4)
          ? "public"
          : undefined;
    }
    return !host.includes(".") || BLOCKED_NAMES.test(host) ? "private" : "public";
  }
  return undefined;
}
