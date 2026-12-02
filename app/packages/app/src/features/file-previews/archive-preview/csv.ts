/** Rows shown, columns shown and rows parsed for a member table. The member is already bounded to 256 KiB. */
export const CSV_VIEW_ROWS = 200;
export const CSV_VIEW_COLUMNS = 20;
const CSV_PARSE_ROWS = 5000;

export interface CsvTable {
  /** At most CSV_VIEW_ROWS rows of at most CSV_VIEW_COLUMNS cells. */
  rows: string[][];
  /** Widest row seen in the parsed rows. */
  columns: number;
  /** Rows parsed (capped), so "200 of 5000+" can be shown honestly. */
  parsedRows: number;
  /** Parsing stopped at its row cap; more rows may exist. */
  moreRows: boolean;
  truncatedRows: boolean;
  truncatedColumns: boolean;
}

export function delimiterFor(path: string): "," | "\t" | null {
  if (/\.csv$/i.test(path)) return ",";
  if (/\.tsv$/i.test(path)) return "\t";
  return null;
}

/**
 * A small RFC 4180 style parser: quoted fields with doubled quotes, embedded delimiters and
 * line breaks, CRLF or LF rows. It never throws; malformed quoting yields best-effort text.
 * Output is bounded, so a hostile member cannot grow the view.
 */
export function parseDelimited(text: string, delimiter: "," | "\t"): CsvTable {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let started = false;
  let moreRows = false;
  let parsedRows = 0;
  let columns = 0;

  const endRow = () => {
    row.push(field);
    field = "";
    columns = Math.max(columns, row.length);
    parsedRows += 1;
    if (rows.length < CSV_VIEW_ROWS) rows.push(row.slice(0, CSV_VIEW_COLUMNS));
    row = [];
    started = false;
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else quoted = false;
      continue;
    }
    if (ch === '"' && field === "") {
      quoted = true;
      started = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
      started = true;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      endRow();
      if (parsedRows >= CSV_PARSE_ROWS) {
        moreRows = i + 1 < text.length;
        break;
      }
    } else {
      field += ch;
      started = true;
    }
  }
  if (!moreRows && (started || field !== "" || row.length)) endRow();

  return {
    rows,
    columns,
    parsedRows,
    moreRows,
    truncatedRows: parsedRows > rows.length,
    truncatedColumns: columns > CSV_VIEW_COLUMNS,
  };
}
