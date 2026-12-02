import { memo, useCallback } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ReaderMarkedText, type MarkRange } from "@/features/file-previews/reader-chrome";
import type { OfficeBlock } from "./model";
import type { OfficeText } from "./strings";
import { OfficeTable, type TableFocus } from "./table-view";

export interface OfficeBlockViewProps {
  block: OfficeBlock;
  index: number;
  marks?: readonly MarkRange[];
  cellMarks?: ReadonlyMap<string, readonly MarkRange[]>;
  focus: TableFocus | null;
  scale: number;
  lineFactor: number;
  text: OfficeText;
  onBlockLayout: (index: number, y: number) => void;
  pagination: TableFocus;
  onPagination: (index: number, position: TableFocus) => void;
}

const NO_MARKS: ReadonlyMap<string, readonly MarkRange[]> = new Map();

/** Heading size by level: 1 is the largest; deeper levels step down and then stay at body size. */
export function headingScale(level: number | undefined): "2xl" | "xl" | "lg" | "base" {
  const depth = Math.min(4, Math.max(1, level ?? 1));
  return (["2xl", "xl", "lg", "base"] as const)[depth - 1];
}

export const OfficeBlockView = memo(function OfficeBlockView({
  block,
  index,
  marks,
  cellMarks,
  focus,
  scale,
  lineFactor,
  text,
  onBlockLayout,
  pagination,
  onPagination,
}: OfficeBlockViewProps) {
  const changePagination = useCallback(
    (position: TableFocus) => onPagination(index, position),
    [index, onPagination],
  );
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => onBlockLayout(index, event.nativeEvent.layout.y),
    [index, onBlockLayout],
  );
  if (block.kind === "table")
    return (
      <View onLayout={onLayout}>
        <OfficeTable
          rows={block.rows}
          marks={cellMarks ?? NO_MARKS}
          focus={focus}
          scale={scale}
          lineFactor={lineFactor}
          text={text}
          pagination={pagination}
          onPagination={changePagination}
        />
      </View>
    );
  if (block.kind === "heading")
    return (
      <View onLayout={onLayout}>
        <ReaderMarkedText
          text={block.text}
          marks={marks}
          accessibilityRole="header"
          style={styles.heading(headingScale(block.level), scale, lineFactor)}
        />
      </View>
    );
  if (block.kind === "list-item")
    return (
      <View onLayout={onLayout} style={styles.listItem((block.level ?? 0) * 16)}>
        <Text style={styles.bullet(scale, lineFactor)}>•</Text>
        <View style={styles.listText}>
          <ReaderMarkedText
            text={block.text}
            marks={marks}
            style={styles.body(scale, lineFactor)}
          />
        </View>
      </View>
    );
  return (
    <View onLayout={onLayout}>
      <ReaderMarkedText text={block.text} marks={marks} style={styles.body(scale, lineFactor)} />
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  body: (scale: number, lineFactor: number) => ({
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content * scale,
    lineHeight: theme.fontSize.content * scale * lineFactor,
  }),
  heading: (size: "2xl" | "xl" | "lg" | "base", scale: number, lineFactor: number) => ({
    color: theme.colors.foreground,
    fontSize: theme.fontSize[size] * scale,
    fontWeight: size === "base" ? theme.fontWeight.medium : theme.fontWeight.semibold,
    lineHeight: theme.fontSize[size] * scale * (lineFactor - 0.1),
  }),
  listItem: (indent: number) => ({
    flexDirection: "row" as const,
    gap: theme.spacing[2],
    paddingLeft: indent,
  }),
  listText: { flex: 1, minWidth: 0 },
  bullet: (scale: number, lineFactor: number) => ({
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.content * scale,
    lineHeight: theme.fontSize.content * scale * lineFactor,
  }),
}));
