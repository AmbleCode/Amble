import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

export type McpOauthNetworkCode =
  | "MCP_OAUTH_URL_REFUSED"
  | "MCP_OAUTH_ADDRESS_REFUSED"
  | "MCP_OAUTH_REDIRECT_REFUSED"
  | "MCP_OAUTH_RESPONSE_TOO_LARGE"
  | "MCP_OAUTH_TIMEOUT"
  | "MCP_OAUTH_REQUEST_FAILED";

export class McpOauthNetworkError extends Error {
  constructor(readonly code: McpOauthNetworkCode) {
    super(code);
    this.name = "McpOauthNetworkError";
  }
}

/** [first octet, second-octet min, second-octet max] of each refused IPv4 block. */
const BLOCKED_V4: readonly (readonly [number, number, number])[] = [
  [0, 0, 255],
  [10, 0, 255],
  [127, 0, 255],
  [100, 64, 127],
  [169, 254, 254],
  [172, 16, 31],
  [192, 168, 168],
  [198, 18, 19],
];

function v4Blocked(parts: number[]): boolean {
  const [a = 0, b = 0, c = 0, d = 0] = parts;
  // Azure's platform and agent address.
  if (a === 168 && b === 63 && c === 129 && d === 16) return true;
  if (a >= 224 || (a === 192 && b === 0 && c === 0)) return true;
  return BLOCKED_V4.some(([first, low, high]) => a === first && b >= low && b <= high);
}

/** True for loopback, private, link-local, metadata, multicast and reserved addresses. */
export function isBlockedAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return v4Blocked(address.split(".").map(Number));
  if (family !== 6) return true;
  const lower = address.toLowerCase();
  const mapped = /^(?:0{0,4}:){0,5}:?ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (mapped?.[1]) return v4Blocked(mapped[1].split(".").map(Number));
  const first = parseInt(lower.split(":")[0] || "0", 16);
  // `::`, `::1`, IPv4-compatible `::a.b.c.d` and IPv4-mapped hex forms share a zero first
  // hextet. They are deprecated but some stacks still translate them to the embedded IPv4.
  if (first === 0) return true;
  return (
    (first & 0xffc0) === 0xfe80 || // link-local
    (first & 0xfe00) === 0xfc00 || // unique local
    (first & 0xff00) === 0xff00 || // multicast
    lower.startsWith("64:ff9b:") // NAT64 could reach a private v4
  );
}

/**
 * Loopback and private-network addresses: the part of the blocked ranges an owner may approve
 * for a server they typed. Link-local, cloud metadata, multicast and reserved stay refused.
 */
export function isPrivateNetworkAddress(address: string): boolean {
  const family = net.isIP(address);
  const lower = address.toLowerCase();
  const mapped = /^(?:0{0,4}:){0,5}:?ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  const v4 = family === 4 ? lower : mapped?.[1];
  if (v4) {
    // Alibaba Cloud's metadata service sits inside the shared 100.64/10 range.
    if (v4 === "100.100.100.200") return false;
    const [a = 0, b = 0] = v4.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (family !== 6) return false;
  // AWS serves metadata from inside the unique local range.
  if (lower === "fd00:ec2::254") return false;
  return lower === "::1" || (parseInt(lower.split(":")[0] || "0", 16) & 0xfe00) === 0xfc00;
}

const refusedAddress = (address: string, approved: boolean) =>
  isBlockedAddress(address) && !(approved && isPrivateNetworkAddress(address));

const bareHost = (url: URL) => url.hostname.replace(/^\[|\]$/g, "").toLowerCase();

const isLocalName = (host: string) =>
  host === "localhost" ||
  host.endsWith(".localhost") ||
  host.endsWith(".local") ||
  host.endsWith(".internal");

/**
 * https only, no credentials in the URL, no literal blocked address, no local names.
 *
 * `ownerOrigin` is the origin of a server address the owner typed and then approved. On that
 * origin alone, http, local names and private-network addresses are accepted. An address a
 * server hands out (redirect, metadata) that points anywhere else inward stays refused.
 */
export function assertPublicHttpsUrl(raw: string, ownerOrigin?: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new McpOauthNetworkError("MCP_OAUTH_URL_REFUSED");
  }
  const host = bareHost(url);
  const approved = url.origin === ownerOrigin;
  if (
    (url.protocol !== "https:" && !(approved && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    !host ||
    // IPv6 zone identifiers (`fe80::1%eth0`) parse as a name, not an IP, and would bypass
    // the address checks below while still reaching a local interface.
    host.includes("%") ||
    (!approved && isLocalName(host)) ||
    (net.isIP(host) !== 0 && refusedAddress(host, approved))
  )
    throw new McpOauthNetworkError("MCP_OAUTH_URL_REFUSED");
  return url;
}

export interface GuardedResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: string;
}

export interface GuardedFetchOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  /** See {@link assertPublicHttpsUrl}. */
  ownerOrigin?: string;
}

/** Injectable so the OAuth flow can be tested without a network. */
export type GuardedFetch = (url: string, options?: GuardedFetchOptions) => Promise<GuardedResponse>;

interface AddressAnswer {
  address: string;
  family: number;
}

export type Resolver = (
  hostname: string,
  callback: (error: NodeJS.ErrnoException | null, addresses: AddressAnswer[]) => void,
) => void;

const resolveAll: Resolver = (hostname, callback) =>
  dnsLookup(hostname, { all: true }, (error, addresses) =>
    callback(error, addresses as AddressAnswer[]),
  );

/**
 * Whether signing in to this typed address needs the owner's approval first: it is http, a local
 * name, or an address on this computer or network. Addresses no approval covers answer false and
 * are refused by {@link assertPublicHttpsUrl} or the lookup.
 */
export async function needsOwnerApproval(
  raw: string,
  resolve: Resolver = resolveAll,
): Promise<boolean> {
  if (!URL.canParse(raw)) return false;
  const url = new URL(raw);
  const host = bareHost(url);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return false;
  if (!host || host.includes("%")) return false;
  if (net.isIP(host) !== 0)
    return !refusedAddress(host, true) && (url.protocol === "http:" || isBlockedAddress(host));
  if (url.protocol === "http:" || isLocalName(host)) return true;
  const addresses = await new Promise<AddressAnswer[]>((done) =>
    resolve(host, (error, list) => done(error ? [] : list)),
  );
  return (
    addresses.some((row) => isBlockedAddress(row.address)) &&
    !addresses.some((row) => refusedAddress(row.address, true))
  );
}

/**
 * Resolve once, reject every blocked answer, and connect to exactly the validated address.
 *
 * Node 20+ enables `autoSelectFamily` by default, so the lookup callback is asked with
 * `all: true` and must answer with an array. Returning a bare string there fails with
 * `ERR_INVALID_IP_ADDRESS`, which made every guarded request unusable on current Node.
 */
export function createPinnedLookup(
  resolve: Resolver = resolveAll,
  approved = false,
): NonNullable<https.RequestOptions["lookup"]> {
  return (hostname, options, callback) => {
    resolve(hostname, (error, addresses) => {
      if (error) return callback(error, "", 4);
      const list = Array.isArray(addresses) ? addresses : [];
      const chosen = list[0];
      if (!chosen || list.some((row) => refusedAddress(row.address, approved)))
        return callback(new McpOauthNetworkError("MCP_OAUTH_ADDRESS_REFUSED") as never, "", 4);
      // Node's lookup option type differs between versions; the runtime flag is what matters.
      if ((options as { all?: unknown }).all === true)
        return callback(null, [{ address: chosen.address, family: chosen.family }]);
      return callback(null, chosen.address, chosen.family);
    });
  };
}

const pinnedLookup = createPinnedLookup();
const approvedLookup = createPinnedLookup(resolveAll, true);

function once(url: URL, options: GuardedFetchOptions): Promise<GuardedResponse> {
  const maxBytes = options.maxBytes ?? 256 * 1024;
  const timeoutMs = options.timeoutMs ?? 10_000;
  return new Promise((resolve, reject) => {
    let settled = false;
    let deadline: NodeJS.Timeout | undefined;
    const done = (work: () => void) => {
      if (settled) return;
      settled = true;
      if (deadline) clearTimeout(deadline);
      work();
    };
    const transport = url.protocol === "http:" ? http : https;
    const request = transport.request(
      url,
      {
        method: options.method ?? "GET",
        headers: {
          accept: "application/json",
          ...(options.body ? { "content-length": String(Buffer.byteLength(options.body)) } : {}),
          ...options.headers,
        },
        // The lookup returns only the checked address, so Happy Eyeballs has no second
        // address to try even when it asks for every answer.
        lookup: url.origin === options.ownerOrigin ? approvedLookup : pinnedLookup,
        timeout: timeoutMs,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            request.destroy(new McpOauthNetworkError("MCP_OAUTH_RESPONSE_TOO_LARGE"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          const headers: Record<string, string | undefined> = {};
          for (const [key, value] of Object.entries(response.headers))
            headers[key] = Array.isArray(value) ? value.join(", ") : value;
          done(() =>
            resolve({
              status: response.statusCode ?? 0,
              headers,
              body: Buffer.concat(chunks).toString("utf8"),
            }),
          );
        });
        response.on("error", (error) => done(() => reject(error)));
      },
    );
    // The socket timeout is idle time only; a server that drips bytes could otherwise hold
    // the request open forever.
    deadline = setTimeout(
      () => request.destroy(new McpOauthNetworkError("MCP_OAUTH_TIMEOUT")),
      timeoutMs,
    );
    deadline.unref?.();
    request.on("timeout", () => request.destroy(new McpOauthNetworkError("MCP_OAUTH_TIMEOUT")));
    request.on("error", (error) =>
      done(() =>
        reject(
          error instanceof McpOauthNetworkError
            ? error
            : new McpOauthNetworkError(
                (error as { cause?: unknown }).cause instanceof McpOauthNetworkError
                  ? (error as { cause: McpOauthNetworkError }).cause.code
                  : "MCP_OAUTH_REQUEST_FAILED",
              ),
        ),
      ),
    );
    request.end(options.body);
  });
}

export const guardedFetch: GuardedFetch = async (raw, initial = {}) => {
  let options = initial;
  let url = assertPublicHttpsUrl(raw, initial.ownerOrigin);
  const limit = options.maxRedirects ?? 3;
  for (let hop = 0; hop <= limit; hop++) {
    const response = await once(url, options);
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.location;
    if (!location || hop === limit) throw new McpOauthNetworkError("MCP_OAUTH_REDIRECT_REFUSED");
    url = assertPublicHttpsUrl(new URL(location, url).toString(), initial.ownerOrigin);
    // A redirected request never carries a body or caller headers to another origin. Only the
    // response format survives; a credential header added by a future caller cannot leak here.
    const { body: _body, headers, ...rest } = options;
    options = {
      ...rest,
      method: "GET",
      ...(headers?.accept ? { headers: { accept: headers.accept } } : {}),
    };
  }
  throw new McpOauthNetworkError("MCP_OAUTH_REDIRECT_REFUSED");
};
