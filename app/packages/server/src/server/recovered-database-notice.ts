import type { RecoveredDatabaseNotice } from "@getpaseo/protocol/messages";
import type { QuarantinedDatabase } from "../features/queueing/database-recovery/index.js";

const MAX_TABLES = 32;

/**
 * What a client is told after the host replaced an unreadable database: totals plus the per-table
 * counts, and where the untouched copy is. The notice file beside the database stays the full record.
 */
export function toRecoveredDatabaseNotice(
  quarantined: Pick<QuarantinedDatabase, "quarantinedTo" | "salvage">,
  recoveredAt: string,
): RecoveredDatabaseNotice {
  const counts = Object.values(quarantined.salvage.tables);
  return {
    recoveredAt,
    quarantinedTo: quarantined.quarantinedTo,
    readable: quarantined.salvage.opened,
    restored: counts.reduce((sum, c) => sum + c.restored, 0),
    unreadable: counts.reduce((sum, c) => sum + c.unreadable, 0),
    tables: Object.entries(quarantined.salvage.tables)
      .slice(0, MAX_TABLES)
      .map(([name, count]) => ({ name, restored: count.restored, unreadable: count.unreadable })),
  };
}
