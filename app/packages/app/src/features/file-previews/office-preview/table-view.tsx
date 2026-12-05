import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import {
  ReaderCopyButton,
  ReaderMarkedText,
  type MarkRange,
} from "@/features/file-previews/reader-chrome";
import { tableToTsv } from "./find";
import type { OfficeText } from "./strings";

export const TABLE_ROWS_PER_PAGE = 20;
export const TABLE_COLUMNS_PER_PAGE = 10;
const MIN_COLUMN = 96;
const MAX_COLUMN = 240;
const CHAR_WIDTH = 8;
const SCAN_ROWS = 200;

/** Column widths from content (first rows only), so short columns stay narrow. */
export function columnWidths(rows: readonly (readonly string[])[], count: number): number[] {
  const widths = Array.from({ length: count }, () => MIN_COLUMN);
  for (const row of rows.slice(0, SCAN_ROWS))
    row.forEach((cell, column) => {
      const wanted = Math.min(MAX_COLUMN, cell.length * CHAR_WIDTH + 24);
      if (column < count && wanted > widths[column]) widths[column] = wanted;
    });
  return widths;
}

export interface TableFocus {
  row: number;
  column: number;
}

interface TableProps {
  rows: string[][];
  marks: ReadonlyMap<string, readonly MarkRange[]>;
  focus: TableFocus | null;
  scale: number;
  lineFactor: number;
  text: OfficeText;
  pagination: TableFocus;
  onPagination: (position: TableFocus) => void;
}

interface VisibleCell {
  id: string;
  text: string;
  width: number;
  marks: readonly MarkRange[] | undefined;
  label: string;
}

function buildVisibleRows(input: {
  rows: string[][];
  rowPage: number;
  columnPage: number;
  widths: number[];
  marks: ReadonlyMap<string, readonly MarkRange[]>;
  text: OfficeText;
}): { id: string; cells: VisibleCell[] }[] {
  const { rows, rowPage, columnPage, widths, marks, text } = input;
  const firstRow = rowPage * TABLE_ROWS_PER_PAGE;
  const firstColumn = columnPage * TABLE_COLUMNS_PER_PAGE;
  const visible: { id: string; cells: VisibleCell[] }[] = [];
  for (let r = firstRow; r < Math.min(rows.length, firstRow + TABLE_ROWS_PER_PAGE); r += 1) {
    const cells: VisibleCell[] = [];
    const row = rows[r];
    for (
      let c = firstColumn;
      c < Math.min(row.length, firstColumn + TABLE_COLUMNS_PER_PAGE);
      c += 1
    )
      cells.push({
        id: `cell-${r}-${c}`,
        text: row[c],
        width: widths[c],
        marks: marks.get(`${r}:${c}`),
        label: text("office.table.cell", { row: r + 1, column: c + 1, text: row[c] }),
      });
    visible.push({ id: `row-${r}`, cells });
  }
  return visible;
}

export const OfficeTable = memo(function OfficeTable({
  rows,
  marks,
  focus,
  scale,
  lineFactor,
  text,
  pagination,
  onPagination,
}: TableProps) {
  const rowPage = pagination.row;
  const columnPage = pagination.column;
  const lastFocus = useRef<string | null>(null);
  useEffect(() => {
    const key = focus ? `${focus.row}:${focus.column}` : null;
    if (!focus || key === lastFocus.current) {
      lastFocus.current = key;
      return;
    }
    lastFocus.current = key;
    const row = Math.floor(focus.row / TABLE_ROWS_PER_PAGE);
    const column = Math.floor(focus.column / TABLE_COLUMNS_PER_PAGE);
    if (row !== rowPage || column !== columnPage) onPagination({ row, column });
  }, [focus, onPagination, rowPage, columnPage]);
  const columns = useMemo(() => rows.reduce((max, row) => Math.max(max, row.length), 0), [rows]);
  const widths = useMemo(() => columnWidths(rows, columns), [rows, columns]);
  const getTsv = useCallback(() => tableToTsv(rows), [rows]);
  const previousRows = useCallback(
    () => onPagination({ row: rowPage - 1, column: columnPage }),
    [onPagination, rowPage, columnPage],
  );
  const nextRows = useCallback(
    () => onPagination({ row: rowPage + 1, column: columnPage }),
    [onPagination, rowPage, columnPage],
  );
  const previousColumns = useCallback(
    () => onPagination({ row: rowPage, column: columnPage - 1 }),
    [onPagination, rowPage, columnPage],
  );
  const nextColumns = useCallback(
    () => onPagination({ row: rowPage, column: columnPage + 1 }),
    [onPagination, rowPage, columnPage],
  );

  const visibleRows = useMemo(
    () => buildVisibleRows({ rows, rowPage, columnPage, widths, marks, text }),
    [rows, rowPage, columnPage, widths, marks, text],
  );
  const rowsEnd = Math.min(rows.length, (rowPage + 1) * TABLE_ROWS_PER_PAGE);
  const columnsEnd = Math.min(columns, (columnPage + 1) * TABLE_COLUMNS_PER_PAGE);
  const rowsPaged = rows.length > TABLE_ROWS_PER_PAGE;
  const columnsPaged = columns > TABLE_COLUMNS_PER_PAGE;
  const paged = rowsPaged || columnsPaged;
  const rangeText = [
    rowsPaged
      ? text("office.table.rows", {
          start: rowPage * TABLE_ROWS_PER_PAGE + 1,
          end: rowsEnd,
          total: rows.length,
        })
      : null,
    columnsPaged
      ? text("office.table.columns", {
          start: columnPage * TABLE_COLUMNS_PER_PAGE + 1,
          end: columnsEnd,
          total: columns,
        })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.region}>
      <View style={styles.tableHeader}>
        <Text style={styles.muted}>{text("office.table.label")}</Text>
        <ReaderCopyButton getText={getTsv} label={text("office.table.copy")} />
      </View>
      <ScrollView horizontal>
        <View accessibilityLabel={text("office.table.label")} style={styles.table}>
          {visibleRows.map((row) => (
            <View key={row.id} style={styles.row}>
              {row.cells.map((cell) => (
                <View key={cell.id} style={styles.cell(cell.width)}>
                  <ReaderMarkedText
                    text={cell.text}
                    marks={cell.marks}
                    accessibilityLabel={cell.label}
                    style={styles.text(scale, lineFactor)}
                  />
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      {paged ? (
        <View style={styles.footer}>
          <Text style={styles.muted} accessibilityLiveRegion="polite">
            {rangeText}
          </Text>
          <View style={styles.pager}>
            {rows.length > TABLE_ROWS_PER_PAGE ? (
              <>
                <Button size="sm" variant="ghost" disabled={!rowPage} onPress={previousRows}>
                  {text("office.table.previousRows")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={(rowPage + 1) * TABLE_ROWS_PER_PAGE >= rows.length}
                  onPress={nextRows}
                >
                  {text("office.table.nextRows")}
                </Button>
              </>
            ) : null}
            {columns > TABLE_COLUMNS_PER_PAGE ? (
              <>
                <Button size="sm" variant="ghost" disabled={!columnPage} onPress={previousColumns}>
                  {text("office.table.previousColumns")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={(columnPage + 1) * TABLE_COLUMNS_PER_PAGE >= columns}
                  onPress={nextColumns}
                >
                  {text("office.table.nextColumns")}
                </Button>
              </>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  region: { gap: theme.spacing[1] },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  table: { borderTopWidth: 1, borderLeftWidth: 1, borderColor: theme.colors.border },
  row: { flexDirection: "row" },
  cell: (width: number) => ({
    width,
    padding: theme.spacing[2],
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  }),
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  pager: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1] },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  text: (scale: number, lineFactor: number) => ({
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content * scale,
    lineHeight: theme.fontSize.content * scale * lineFactor,
  }),
}));
