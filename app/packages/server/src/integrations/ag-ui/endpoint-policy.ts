import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { AG_UI_DIAGNOSTIC_CODES, AgUiError } from "./errors.js";

export type AddressClass = "public" | "loopback" | "private" | "never";

export interface AgUiEndpoint {
  /** Normalized URL string. Every later check and the disclosure confirmation bind to it. */
  url: string;
  origin: string;
  /** Host and port only, safe for diagnostics. */
  hostPort: string;
  loopback: boolean;
}

export type AddressResolver = (hostname: string) => Promise<readonly string[]>;

const defaultResolver: AddressResolver = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map((row) => row.address);

function classifyV4(address: string): AddressClass {
  const [a, b, c] = address.split(".").map(Number) as [number, number, number, number];
  if (a === 127) return "loopback";
  if (a === 0 || a >= 224) return "never";
  if (a === 169 && b === 254) return "never";
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return "private";
  if (a === 100 && b >= 64 && b <= 127) return "private";
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return "private";
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return "private";
  if (a === 203 && b === 0 && c === 113) return "private";
  return "public";
}

export function classifyAddress(address: string): AddressClass {
  const family = isIP(address);
  if (family === 4) return classifyV4(address);
  if (family !== 6) return "never";
  const lower = address.toLowerCase();
  if (lower === "::1") return "loopback";
  if (lower === "::") return "never";
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (mapped) return classifyV4(mapped[1]!);
  if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(lower)) return "never";
  if (/^fe[89ab]/.test(lower) || lower.startsWith("ff")) return "never";
  if (/^f[cd]/.test(lower)) return "private";
  return "public";
}

function isLoopbackName(host: string): boolean {
  return host === "localhost" || host.endsWith(".localhost");
}

function bareHost(url: URL): string {
  return url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
}

function assertAllowedTarget(target: {
  url: URL;
  host: string;
  literal: boolean;
  loopback: boolean;
  allowPrivate: boolean;
}): void {
  const { url, host, literal, loopback, allowPrivate } = target;
  const blocked = () => new AgUiError(AG_UI_DIAGNOSTIC_CODES.ENDPOINT_BLOCKED);
  if (loopback) return;
  if (url.protocol === "http:") throw blocked();
  if (literal) {
    const kind = classifyAddress(host);
    if (kind !== "public" && !(allowPrivate && kind === "private")) throw blocked();
    return;
  }
  if (!host.includes(".")) throw blocked();
}

/**
 * Parse and normalize an endpoint without touching the network. Accepts https, or http only
 * to a loopback host (local development). No userinfo, no fragment, at most 2048 characters.
 * A private-network literal parses only with `allowPrivate`, which the caller sets only for an
 * endpoint whose exact host:port the Owner confirmed; plain http and link-local, unspecified and
 * multicast addresses stay refused either way.
 */
export function parseEndpoint(
  input: string,
  options: { allowPrivate?: boolean } = {},
): AgUiEndpoint {
  if (typeof input !== "string" || input.length === 0 || input.length > 2048) {
    throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.ENDPOINT_INVALID);
  }
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.ENDPOINT_INVALID);
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash ||
    !url.hostname
  ) {
    throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.ENDPOINT_INVALID);
  }
  const host = bareHost(url);
  const literal = isIP(host) !== 0;
  const loopback = literal ? classifyAddress(host) === "loopback" : isLoopbackName(host);
  assertAllowedTarget({
    url,
    host,
    literal,
    loopback,
    allowPrivate: options.allowPrivate === true,
  });
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  return {
    url: url.toString(),
    origin: url.origin,
    hostPort: `${url.hostname}:${port}`,
    loopback,
  };
}

export interface ResolvedEndpoint extends AgUiEndpoint {
  /** The address the request must connect to. A second lookup could move it (DNS rebinding). */
  address: string;
}

function resolveWithAbort(
  resolver: AddressResolver,
  host: string,
  signal?: AbortSignal,
): Promise<readonly string[]> {
  return new Promise<readonly string[]>((resolve, reject) => {
    const onAbort = () => reject(new AgUiError(AG_UI_DIAGNOSTIC_CODES.UNREACHABLE));
    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });
    resolver(host)
      .then(resolve, () => reject(new AgUiError(AG_UI_DIAGNOSTIC_CODES.UNREACHABLE)))
      .finally(() => signal?.removeEventListener("abort", onAbort));
  });
}

/**
 * Resolve the host and classify every answer. A public name that answers with a loopback,
 * private or never-allowed address is refused; so is any answer in the never-allowed classes.
 * An Owner-confirmed private-network host may also answer with private addresses, but never
 * with loopback. This runs on every call, so a changed answer is classified again.
 */
export async function resolveEndpoint(
  input: string,
  resolver: AddressResolver = defaultResolver,
  signal?: AbortSignal,
  /** The host:port the Owner confirmed as a private-network endpoint, read at call time. */
  privateNetworkHostPort?: string,
): Promise<ResolvedEndpoint> {
  const loose = parseEndpoint(input, { allowPrivate: true });
  const confirmed =
    privateNetworkHostPort !== undefined && privateNetworkHostPort === loose.hostPort;
  const endpoint = confirmed ? loose : parseEndpoint(input);
  const host = bareHost(new URL(endpoint.url));
  let addresses: readonly string[];
  if (isIP(host)) addresses = [host];
  else if (isLoopbackName(host)) addresses = ["127.0.0.1"];
  else addresses = await resolveWithAbort(resolver, host, signal);
  if (addresses.length === 0 || addresses.length > 64) {
    throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.UNREACHABLE);
  }
  for (const address of addresses) {
    const kind = classifyAddress(address);
    if (kind === "never") throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.ENDPOINT_BLOCKED);
    // A confirmed private-network host may answer with public or private addresses, never
    // loopback (a rebind to this computer's own services). Everything else must be public.
    const allowed = endpoint.loopback
      ? kind === "loopback"
      : kind === "public" || (confirmed && kind === "private");
    if (!allowed) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.ENDPOINT_BLOCKED);
  }
  return { ...endpoint, address: addresses[0]! };
}
