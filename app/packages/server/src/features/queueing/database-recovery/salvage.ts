import type { DaemonDatabase } from "../../../server/database/index.js";

export interface SalvageReport {
  /** The copy could be opened as a database at all. */
  opened: boolean;
  tables: Record<string, { restored: number; unreadable: number }>;
}

// The records tables are copies of files that are still there, and are rebuilt from them.
const SKIPPED_TABLES = new Set([
  "schema_versions",
  "records_agents",
  "records_workspaces",
  "records_files",
]);

interface Row {
  [column: string]: unknown;
}

function quote(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** Appends rows until one cannot be read. False when the scan stopped on a damaged page. */
function readRows(iterable: Iterable<Row>, into: Row[]): boolean {
  try {
    for (const row of iterable) into.push({ ...row });
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads every row it can from the copy of an unreadable database into the new one, table by
 * table, in the order the new schema created them (so parents precede children). A page that
 * cannot be read stops that table's scan and is counted, never thrown. A row the new schema
 * refuses is skipped. Only columns present in both are copied.
 */
export function salvageTables(input: { source: string; target: DaemonDatabase }): SalvageReport {
  const report: SalvageReport = { opened: false, tables: {} };
  const sqlite = process.getBuiltinModule?.("node:sqlite");
  if (!sqlite) return report;
  let source: InstanceType<typeof sqlite.DatabaseSync> | undefined;
  try {
    source = new sqlite.DatabaseSync(input.source, { readOnly: true });
    // Reading the table list is the first thing a damaged header refuses.
    source.prepare("SELECT 1 FROM sqlite_master LIMIT 1").get();
  } catch {
    try {
      source?.close();
    } catch {
      // A copy that cannot be read may not close either.
    }
    return report;
  }
  report.opened = true;
  try {
    const tables = input.target.read((sql) =>
      sql
        .all<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
        )
        .map((row) => row.name)
        .filter((name) => !SKIPPED_TABLES.has(name)),
    );
    for (const table of tables) {
      const counts = { restored: 0, unreadable: 0 };
      report.tables[table] = counts;
      const columns = input.target.read((sql) =>
        sql.all<{ name: string }>(`PRAGMA table_info(${quote(table)})`).map((row) => row.name),
      );
      let rows: Row[] = [];
      let usable: string[];
      try {
        const present = new Set(
          (source.prepare(`PRAGMA table_info(${quote(table)})`).all() as unknown as Row[]).map(
            (row) => String(row.name),
          ),
        );
        usable = columns.filter((column) => present.has(column));
        if (!usable.length) continue;
        const statement = source.prepare(
          `SELECT ${usable.map(quote).join(", ")} FROM ${quote(table)}`,
        );
        // One row at a time, so rows before a damaged page are still kept.
        if (!readRows(statement.iterate() as Iterable<Row>, rows)) counts.unreadable++;
      } catch {
        counts.unreadable++;
        continue;
      }
      for (const row of rows) {
        try {
          input.target.write((sql) =>
            sql.run(
              `INSERT OR IGNORE INTO ${quote(table)} (${usable.map(quote).join(", ")}) VALUES (${usable
                .map(() => "?")
                .join(", ")})`,
              ...usable.map((column) => row[column] as never),
            ),
          );
          counts.restored++;
        } catch {
          counts.unreadable++;
        }
      }
      rows = [];
    }
  } finally {
    try {
      source.close();
    } catch {
      // Closing a damaged copy may fail; it is a copy.
    }
  }
  return report;
}
