import type { CredentialPool } from "./pool.js";
import type { PoolAuthType } from "./types.js";

/**
 * A saved Amble connection that can serve requests: a direct key profile or a native login home.
 * Descriptors carry metadata only, never a secret.
 */
export interface PoolConnection {
  connectionId: string;
  /** Same-service grouping used by Automatic switching and the pool (`claude`, `codex`, ...). */
  provider: string;
  label: string;
  authType: PoolAuthType;
  source: string;
  accountFingerprint?: string;
}

export interface ReconcileResult {
  added: string[];
  removed: string[];
}

/**
 * Make the pool follow the connections the host already has (seed, prune,
 * keep priorities contiguous). The existing add and remove flows stay the owners of connections;
 * the pool adds ordering, status and cooldown state on top.
 *
 *   - A connection with no entry gets one, appended, unless its source was removed on purpose.
 *   - An entry whose connection is gone is dropped, with no suppression, because there is nothing
 *     left to re-seed.
 */
export function reconcilePool(
  pool: CredentialPool,
  connections: readonly PoolConnection[],
): ReconcileResult {
  const result: ReconcileResult = { added: [], removed: [] };
  const byProvider = new Map<string, PoolConnection[]>();
  for (const connection of connections) {
    const list = byProvider.get(connection.provider) ?? [];
    list.push(connection);
    byProvider.set(connection.provider, list);
  }

  for (const provider of new Set([...pool.providers(), ...byProvider.keys()])) {
    const live = byProvider.get(provider) ?? [];
    const liveIds = new Set(live.map((connection) => connection.connectionId));
    for (const entry of pool.list(provider)) {
      // Entries that hold their own tokens are not mirrors of a saved connection.
      if (!entry.connectionId || liveIds.has(entry.connectionId)) continue;
      pool.removeEntry(provider, entry.id);
      // Dropping an orphan must not block the same source from seeding again later.
      pool.clearSuppression(provider, entry.source);
      result.removed.push(entry.id);
    }
    const known = new Set(pool.list(provider).map((entry) => entry.connectionId));
    for (const connection of live) {
      if (known.has(connection.connectionId)) continue;
      if (pool.isSourceSuppressed(provider, connection.source)) continue;
      const { entry } = pool.addEntry({
        provider,
        connectionId: connection.connectionId,
        label: connection.label,
        authType: connection.authType,
        source: connection.source,
        ...(connection.accountFingerprint
          ? { accountFingerprint: connection.accountFingerprint }
          : {}),
      });
      result.added.push(entry.id);
    }
  }
  return result;
}
