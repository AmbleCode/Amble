import { useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { readSpreadsheet, spreadsheetCell, spreadsheetRange } from "./model";

export default function SpreadsheetThumbnailView({
  bytes,
  filename,
}: {
  bytes: Uint8Array;
  filename: string;
}) {
  const { t } = useTranslation();
  const preview = useMemo(() => {
    try {
      const document = readSpreadsheet(bytes, filename);
      const name = document.names[0];
      const sheet = document.workbook.Sheets[name];
      const range = spreadsheetRange(sheet);
      return {
        name,
        rows: Array.from({ length: Math.min(7, range.rows) }, (_, row) =>
          Array.from({ length: Math.min(4, range.columns) }, (_cell, column) =>
            spreadsheetCell(sheet, row, column),
          ),
        ),
      };
    } catch {
      return null;
    }
  }, [bytes, filename]);
  if (!preview)
    return <Text style={styles.label}>{t("artifactsLibrary.thumbnailUnavailable")}</Text>;
  return (
    <View style={styles.sheet} testID="artifact-spreadsheet-thumbnail">
      <Text style={styles.label} numberOfLines={1}>
        {preview.name}
      </Text>
      {preview.rows.map((cells) => (
        <View key={cells[0]?.address} style={styles.row}>
          {cells.map((cell) => (
            <Text key={cell.address} style={styles.cell} numberOfLines={1}>
              {cell.text}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  sheet: {
    flex: 1,
    width: "100%",
    padding: theme.spacing[2],
    backgroundColor: theme.colors.surface0,
  },
  row: { flexDirection: "row" },
  cell: {
    flex: 1,
    minWidth: 0,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    padding: theme.spacing[1],
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  label: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingBottom: theme.spacing[2],
  },
}));
