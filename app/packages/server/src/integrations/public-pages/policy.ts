import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class PublicPageError extends Error {
  constructor(
    readonly code:
      | "SONG_RESEARCH_INVALID_URL"
      | "SONG_RESEARCH_NETWORK_DENIED"
      | "SONG_RESEARCH_UNAVAILABLE"
      | "SONG_RESEARCH_CANCELLED"
      | "SONG_RESEARCH_LIMIT"
      | "SONG_RESEARCH_UNSUPPORTED_CONTENT"
      | "SONG_RESEARCH_EMPTY_SOURCE",
  ) {
    super(code);
    this.name = "PublicPageError";
  }
}

/** Conservative IPv4-only transport; IPv6 literals are explicitly unsupported. */
export function isPublicPageAddress(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split(".").map(Number);
  if (a === 0 || a === 10 || a === 127 || a! >= 224) return false;
  return !isReservedSubnet(a!, b!, c!);
}

function isReservedSubnet(a: number, b: number, c: number): boolean {
  switch (a) {
    case 100:
      return b >= 64 && b <= 127;
    case 169:
      return b === 254;
    case 172:
      return b >= 16 && b <= 31;
    case 192:
      return b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99);
    case 198:
      return b === 18 || b === 19 || (b === 51 && c === 100);
    case 203:
      return b === 0 && c === 113;
    default:
      return false;
  }
}

export interface PublicPageTarget {
  url: URL;
  address: string;
}
export type PublicPageResolver = (hostname: string) => Promise<readonly string[]>;
const resolveAddresses: PublicPageResolver = async (hostname) =>
  (await lookup(hostname, { family: 4, all: true, verbatim: true })).map((row) => row.address);

export function publicPageUrl(input: string): URL {
  if (input.length > 4096) throw new PublicPageError("SONG_RESEARCH_INVALID_URL");
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new PublicPageError("SONG_RESEARCH_INVALID_URL");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && url.port !== (url.protocol === "https:" ? "443" : "80"))
  )
    throw new PublicPageError("SONG_RESEARCH_INVALID_URL");
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    host.includes(":") ||
    (!isIP(host) &&
      (!host.includes(".") ||
        /(?:^|\.)(localhost|local|internal|home|lan|invalid|test|example)$/.test(host)))
  )
    throw new PublicPageError("SONG_RESEARCH_NETWORK_DENIED");
  url.hash = "";
  return url;
}

/** Abort the wait, not the OS resolver; late DNS answers can never start a request. */
export function publicPageWait<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new PublicPageError("SONG_RESEARCH_CANCELLED"));
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new PublicPageError("SONG_RESEARCH_CANCELLED"));
    signal.addEventListener("abort", abort, { once: true });
    work
      .then((value) => {
        if (signal.aborted) abort();
        else resolve(value);
        return undefined;
      }, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

export async function resolvePublicPage(
  input: string,
  signal: AbortSignal,
  resolver: PublicPageResolver = resolveAddresses,
): Promise<PublicPageTarget> {
  const url = publicPageUrl(input);
  const host = url.hostname.replace(/\.$/, "");
  const addresses = isIP(host) ? [host] : await publicPageWait(resolver(host), signal);
  if (signal.aborted) throw new PublicPageError("SONG_RESEARCH_CANCELLED");
  if (
    !addresses.length ||
    addresses.length > 64 ||
    addresses.some((address) => !isPublicPageAddress(address))
  )
    throw new PublicPageError("SONG_RESEARCH_NETWORK_DENIED");
  return { url, address: addresses[0]! };
}
