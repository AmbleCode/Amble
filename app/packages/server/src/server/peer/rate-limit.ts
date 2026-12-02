export interface PeerRateLimiter {
  /** True when the key may proceed; false when its window budget is exhausted. */
  check(key: string): boolean;
  /** Clear one key, or every key when omitted. */
  reset(key?: string): void;
}

export const PEER_RATE_LIMIT_DEFAULT = 5;
export const PEER_RATE_LIMIT_WINDOW_MS = 60 * 1000;

interface Window {
  windowStart: number;
  count: number;
}

/**
 * Fixed-window per-key limiter for peer requests. A key is allowed
 * `limit` requests per `windowMs`; the window resets wholesale rather than
 * sliding, which is enough to blunt probes and claim spam without tracking
 * individual timestamps. `now` is injectable for tests.
 */
export function createPeerRateLimiter(options?: {
  now?: () => number;
  limit?: number;
  windowMs?: number;
}): PeerRateLimiter {
  const now = options?.now ?? (() => Date.now());
  const limit = options?.limit ?? PEER_RATE_LIMIT_DEFAULT;
  const windowMs = options?.windowMs ?? PEER_RATE_LIMIT_WINDOW_MS;
  const windows = new Map<string, Window>();

  return {
    check(key) {
      const current = now();
      const window = windows.get(key);
      if (!window || current - window.windowStart >= windowMs) {
        windows.set(key, { windowStart: current, count: 1 });
        return true;
      }
      if (window.count >= limit) return false;
      window.count += 1;
      return true;
    },
    reset(key) {
      if (key === undefined) {
        windows.clear();
        return;
      }
      windows.delete(key);
    },
  };
}
