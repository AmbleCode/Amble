export interface AirtableRecordLink {
  baseId: string;
  tableId: string;
  recordId: string;
}

const BASE_PATTERN = /^app[A-Za-z0-9]{14,17}$/u;
const TABLE_PATTERN = /^tbl[A-Za-z0-9]{14,17}$/u;
const RECORD_PATTERN = /^rec[A-Za-z0-9]{14,17}$/u;

/**
 * Airtable record links. The record API needs the table, so a link without a
 * `tbl…` segment (a base or view link) is not a record the host can resolve.
 */
export function parseAirtableRecordLink(value: string): AirtableRecordLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !(url.hostname === "airtable.com" || url.hostname === "www.airtable.com") ||
      url.port ||
      url.username ||
      url.password
    )
      return null;
    const segments = url.pathname.replace(/\/+$/u, "").split("/").filter(Boolean);
    if (segments.length < 3 || segments.length > 4) return null;
    const baseId = segments[0]!;
    const tableId = segments[1]!;
    const recordId = segments[segments.length - 1]!;
    if (
      !BASE_PATTERN.test(baseId) ||
      !TABLE_PATTERN.test(tableId) ||
      !RECORD_PATTERN.test(recordId)
    )
      return null;
    return { baseId, tableId, recordId };
  } catch {
    return null;
  }
}
