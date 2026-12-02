import { memo, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { CsvTable } from "./csv";
import { CSV_VIEW_COLUMNS, CSV_VIEW_ROWS } from "./csv";
import type { ArchiveText } from "./strings";

const MIN_COLUMN = 80;
const MAX_COLUMN = 240;
const CHAR_WIDTH = 8;

function widthsFor(rows: readonly (readonly string[])[], count: number): number[] {
  const widths = Array.from({ length: count }, () => MIN_COLUMN);
  for (const row of rows)
    row.forEach((cell, column) => {
      const wanted = Math.min(MAX_COLUMN, cell.length * CHAR_WIDTH + 20);
      if (wanted > widths[column]) widths[column] = wanted;
    });
  return widths;
}

/** The first rows and columns of a CSV or TSV member, as a table. Selectable text, no links. */
export const ArchiveCsvTable = memo(function ArchiveCsvTable({
  table,
  text,
}: {
  table: CsvTable;
  text: ArchiveText;
}) {
  const columns = Math.min(table.columns, CSV_VIEW_COLUMNS);
  const widths = useMemo(() => widthsFor(table.rows, columns), [table.rows, columns]);
  const rows = useMemo(() => {
    const occurrences = new Map<string, number>();
    return table.rows.map((row) => {
      const content = JSON.stringify(row);
      const occurrence = (occurrences.get(content) ?? 0) + 1;
      occurrences.set(content, occurrence);
      return { row, key: `${content}:${occurrence}` };
    });
  }, [table.rows]);
  if (table.rows.length === 0) return <Text style={styles.muted}>{text("archive.csv.empty")}</Text>;
  return (
    <View style={styles.region}>
      <ScrollView horizontal>
        <View style={styles.table} accessibilityLabel="Table">
          {rows.map(({ row, key }) => (
            <View key={key} style={styles.row}>
              {Array.from({ length: columns }, (_, c) => (
                <View key={`c${c}`} style={styles.cell(widths[c])}>
                  <Text selectable style={styles.text}>
                    {row[c] ?? ""}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      {table.truncatedRows ? (
        <Text style={styles.muted}>
          {text(table.moreRows ? "archive.csv.rowsMore" : "archive.csv.rows", {
            rows: CSV_VIEW_ROWS,
            total: table.parsedRows,
          })}
        </Text>
      ) : null}
      {table.truncatedColumns ? (
        <Text style={styles.muted}>
          {text("archive.csv.columns", { columns: CSV_VIEW_COLUMNS, total: table.columns })}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  region: { gap: theme.spacing[2] },
  table: { borderTopWidth: 1, borderLeftWidth: 1, borderColor: theme.colors.border },
  row: { flexDirection: "row" },
  cell: (width: number) => ({
    width,
    padding: theme.spacing[2],
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  }),
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
