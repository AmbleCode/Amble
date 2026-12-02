import type { BotsRunAuditEntry } from "./contracts.js";

const HEADER = [
  "seq",
  "runId",
  "phase",
  "at",
  "botId",
  "initiatorKind",
  "initiatorSourceId",
  "action",
  "secretRequested",
  "detail",
] as const;

/** Quote a cell and neutralize spreadsheet formulas (CSV injection). */
export function csvCell(value: string): string {
  const neutralized = /^\s*[=+\-@]|^[\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(neutralized) || neutralized !== value
    ? `"${neutralized.replace(/"/g, '""')}"`
    : neutralized;
}

export function auditEntriesToCsv(entries: readonly BotsRunAuditEntry[]): string {
  const rows = entries.map((entry) =>
    [
      String(entry.seq),
      entry.runId,
      entry.phase,
      new Date(entry.at).toISOString(),
      entry.botId,
      entry.initiator.kind,
      entry.initiator.sourceId ?? "",
      entry.action,
      entry.secretRequested ? "true" : "false",
      entry.detail ?? "",
    ]
      .map(csvCell)
      .join(","),
  );
  return `${[HEADER.join(","), ...rows].join("\r\n")}\r\n`;
}
