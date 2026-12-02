import { isIP } from "node:net";

/**
 * Bounded per-address request window for unauthenticated public-link attempts.
 *
 * It keeps a fixed number of keys and folds a caller into a coarser network window when the table
 * is full, for Amble's Node service proxy.
 */
const MAX_TRACKED_KEYS = 10_000;
const OVERFLOW_KEY = "\0overflow";

interface Window {
  start: number;
  count: number;
}

export function createPublicLinkWindowCounter(windowMs: number, now: () => number = Date.now) {
  const windows = new Map<string, Window>();
  const coarse = new Map<string, Window>();
  const sweep = (table: Map<string, Window>, at: number) => {
    for (const [oldest, window] of table) {
      if (at - window.start < windowMs) break;
      table.delete(oldest);
    }
  };
  const count = (table: Map<string, Window>, key: string, at: number) => {
    const current = table.get(key);
    if (current) return ++current.count;
    table.set(key, { start: at, count: 1 });
    return 1;
  };
  return (key: string): number => {
    const at = now();
    sweep(windows, at);
    sweep(coarse, at);
    if (windows.has(key) || windows.size < MAX_TRACKED_KEYS) return count(windows, key, at);
    const shared = coarseKey(key);
    return count(
      coarse,
      coarse.has(shared) || coarse.size < MAX_TRACKED_KEYS ? shared : OVERFLOW_KEY,
      at,
    );
  };
}

/** What a caller past a full table is counted against: an IPv6 /48 or an IPv4 /24. */
function coarseKey(key: string): string {
  if (!key.startsWith("ip:")) return OVERFLOW_KEY;
  const ip = key.slice(3).replace(/%.*$/, "");
  if (isIP(ip) === 4) return `ip:${ip.split(".").slice(0, 3).join(".")}`;
  if (isIP(ip) === 6) return `ip:${ip.split(":").slice(0, 3).join(":")}::/48`;
  return OVERFLOW_KEY;
}

/**
 * What a per-address throttle counts against: an IPv6 caller's /64, which one host can hold whole,
 * so a single machine cannot rotate addresses inside its own prefix to reset the window.
 */
export function publicLinkAddressKey(remoteAddress: string | undefined): string {
  const ip = remoteAddress?.replace(/^::ffff:/i, "") ?? "unknown";
  if (isIP(ip) === 6) {
    const [head = "", tail] = ip.split("::");
    const groups = (part: string) => (part ? part.split(":") : []);
    const width = (part: string[]) =>
      part.reduce((sum, group) => sum + (group.includes(".") ? 2 : 1), 0);
    const zeros =
      tail === undefined ? [] : Array(8 - width(groups(head)) - width(groups(tail))).fill("0");
    const prefix = [...groups(head), ...zeros, ...groups(tail ?? "")].slice(0, 4);
    return `ip:${prefix.map((group) => Number.parseInt(group, 16).toString(16)).join(":")}::/64`;
  }
  return `ip:${ip}`;
}
