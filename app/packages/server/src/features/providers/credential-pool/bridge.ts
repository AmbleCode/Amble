import type { PoolBench } from "./failure-policy.js";

export type PoolConnectionHealth = "ready" | "cooling" | "dead";

export interface PoolCooling {
  /** Epoch ms the connection is usable again. Infinite for a dead login. */
  until: number;
  reason?: string;
}

/**
 * What account switching needs from the pool. A saved connection the pool projected
 * (`cli-account-pool-<entry>`, `direct-key-pool-<entry>`) or mirrors (`connectionId`) is one pool
 * entry. Any other connection is not the pool's: calls do nothing and answer nothing.
 */
export interface PoolConnectionBridge {
  /**
   * A 401 on a pooled login: refresh it now and project the new token. `true` means a fresh token
   * is in place and the request is worth retrying on the same connection.
   */
  refresh(providerId: string): Promise<boolean>;
  /** Persist a bench (including `dead`) on the entry. `true` when an entry holds it. */
  recordBench(providerId: string, bench: PoolBench, model?: string): boolean | void;
  /** The service the entry belongs to, such as `anthropic`; sizes a failure's bench. */
  service?(providerId: string): string | undefined;
  /** The entry's saved state, or undefined when the pool does not hold this connection. */
  health?(providerId: string, model?: string): PoolConnectionHealth | undefined;
  /** The bench holding this connection: null when ready, undefined when the pool does not hold it. */
  cooling?(providerId: string, model?: string): PoolCooling | null | undefined;
  /**
   * The order to try these connections in, from pool priority and rotation strategy. Null when the
   * pool holds none of them. Connections it does not hold follow in the order given.
   */
  rank?(providerIds: readonly string[], currentId: string): string[] | null;
  /** A turn completed on this connection: count the use and clear a transient bench. */
  recordSuccess?(providerId: string, model?: string): void;
}
