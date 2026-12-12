import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Image, ScrollView, Text, View, type ViewStyle, type TextStyle } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { SvgXml } from "react-native-svg";
import { useTranslation } from "react-i18next";
import type { WorkSheet } from "xlsx";
import { isWeb } from "@/constants/platform";
import { useCopyAction } from "@/features/file-previews/reader-chrome";
import { gridRangeTsv, type GridRange } from "./reading-tools";
import { spreadsheetCell, spreadsheetColumn } from "./model";
import {
  drawingBox,
  layoutPageCells,
  sheetGeometry,
  moveLayoutPoint,
  type LayoutCell,
  type LayoutBox,
} from "./layout-geometry";
import type { SavedCellStyle, SavedDrawing, SavedSheetLayout, SavedBorder } from "./layout-types";
import { sheetLayoutText } from "./layout-strings";
import { SavedChartView } from "./layout-chart-view";

interface Point {
  row: number;
  column: number;
}
interface ScrollPosition {
  x: number;
  y: number;
  target: string;
}
function savedBorders(style: SavedCellStyle): ViewStyle {
  return {
    borderTopWidth: style.top?.width,
    borderTopColor: style.top?.color,
    borderBottomWidth: style.bottom?.width,
    borderBottomColor: style.bottom?.color,
    borderLeftWidth: style.left?.width,
    borderLeftColor: style.left?.color,
    borderRightWidth: style.right?.width,
    borderRightColor: style.right?.color,
  };
}
function savedText(style: SavedCellStyle, numeric: boolean, scale: number): TextStyle {
  return {
    color: style.color ?? "#000000",
    fontFamily: style.fontFamily,
    fontSize: Math.min(128, Math.max(6, style.fontSize ?? 14)) * scale,
    fontWeight: style.bold ? "700" : "400",
    fontStyle: style.italic ? "italic" : "normal",
    textDecorationLine: style.underline ? "underline" : "none",
    textAlign: style.horizontal ?? (numeric ? "right" : "left"),
  };
}
function verticalContent(style: SavedCellStyle): ViewStyle["justifyContent"] {
  if (style.vertical === "top") return "flex-start";
  if (style.vertical === "center") return "center";
  return "flex-end";
}
const SavedCell = memo(function SavedCell({
  cell,
  sheet,
  scale,
  selected,
  onSelect,
}: {
  cell: LayoutCell;
  sheet: WorkSheet;
  scale: number;
  selected: boolean;
  onSelect: (point: Point, extend?: boolean) => void;
}) {
  const { t } = useTranslation();
  const value = spreadsheetCell(sheet, cell.row, cell.column);
  const geometry = useMemo<ViewStyle>(
    () => ({
      position: "absolute",
      left: 44 * scale + cell.x * scale,
      top: 24 * scale + cell.y * scale,
      width: cell.width * scale,
      height: cell.height * scale,
      backgroundColor: cell.style.fill ?? "#FFFFFF",
      justifyContent: verticalContent(cell.style),
      ...savedBorders(cell.style),
    }),
    [cell, scale],
  );
  const textStyle = useMemo(
    () => savedText(cell.style, sheet[cell.address]?.t === "n", scale),
    [cell, sheet, scale],
  );
  const press = useCallback(
    (event: { nativeEvent: object }) =>
      onSelect(
        { row: cell.row, column: cell.column },
        "shiftKey" in event.nativeEvent && event.nativeEvent.shiftKey === true,
      ),
    [cell, onSelect],
  );
  const state = useMemo(() => ({ selected }), [selected]);
  const label = cell.merged
    ? sheetLayoutText(t, "spreadsheetLayout.merged", { address: cell.address, text: value.text })
    : `${cell.address}: ${value.text}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={state}
      aria-pressed={selected}
      onPress={press}
      style={[styles.cell, geometry]}
      testID={`saved-cell-${cell.address}`}
    >
      <Text style={textStyle} numberOfLines={cell.style.wrap ? undefined : 1}>
        {value.text}
      </Text>
      <CellBorders cell={cell} scale={scale} />
      {selected ? <View pointerEvents="none" style={styles.selected} /> : null}
    </Pressable>
  );
});
function BorderStroke({
  side,
  border,
  scale,
}: {
  side: "top" | "bottom" | "left" | "right";
  border: SavedBorder;
  scale: number;
}) {
  const geometry = useMemo<ViewStyle>(() => {
    const color = border.color ?? "#000000";
    const base: ViewStyle = { position: "absolute", borderStyle: border.style };
    if (side === "top" || side === "bottom")
      return Object.assign(base, {
        left: 0,
        right: 0,
        [side]: 0,
        borderTopWidth: border.width * scale,
        borderTopColor: color,
      });
    return Object.assign(base, {
      top: 0,
      bottom: 0,
      [side]: 0,
      borderLeftWidth: border.width * scale,
      borderLeftColor: color,
    });
  }, [border, side, scale]);
  return <View pointerEvents="none" style={geometry} />;
}
function CellBorders({ cell, scale }: { cell: LayoutCell; scale: number }) {
  return (
    <>
      {cell.style.top ? <BorderStroke side="top" border={cell.style.top} scale={scale} /> : null}
      {cell.style.bottom ? (
        <BorderStroke side="bottom" border={cell.style.bottom} scale={scale} />
      ) : null}
      {cell.style.left ? <BorderStroke side="left" border={cell.style.left} scale={scale} /> : null}
      {cell.style.right ? (
        <BorderStroke side="right" border={cell.style.right} scale={scale} />
      ) : null}
    </>
  );
}
function SavedMedia({ drawing }: { drawing: SavedDrawing }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const onError = useCallback(() => setFailed(true), []);
  const source = useMemo(() => ({ uri: drawing.image?.uri ?? "" }), [drawing.image]);
  if (failed)
    return (
      <Text accessibilityRole="alert" style={styles.error}>
        SPREADSHEET_MEDIA_DECODE_FAILED
      </Text>
    );
  if (drawing.chart) return <SavedChartView chart={drawing.chart} />;
  if (drawing.image?.svg)
    return <SvgXml xml={drawing.image.svg} width="100%" height="100%" onError={onError} />;
  return (
    <Image
      source={source}
      resizeMode="stretch"
      style={styles.image}
      onError={onError}
      accessibilityLabel={sheetLayoutText(t, "spreadsheetLayout.image")}
    />
  );
}
function DrawingLayer({
  drawing,
  box,
  scale,
}: {
  drawing: SavedDrawing;
  box: { x: number; y: number; width: number; height: number };
  scale: number;
}) {
  const { t } = useTranslation();
  const geometry = useMemo<ViewStyle>(
    () => ({
      position: "absolute",
      left: (44 + box.x) * scale,
      top: (24 + box.y) * scale,
      width: box.width * scale,
      height: box.height * scale,
    }),
    [box, scale],
  );
  return (
    <View
      pointerEvents="none"
      style={geometry}
      accessibilityRole="image"
      accessibilityLabel={
        drawing.chart
          ? sheetLayoutText(t, "spreadsheetLayout.chart", { title: drawing.chart.title })
          : sheetLayoutText(t, "spreadsheetLayout.image")
      }
      testID={`saved-drawing-${drawing.id}`}
    >
      <SavedMedia drawing={drawing} />
    </View>
  );
}
function translateCell(cell: LayoutCell, x: number, y: number): LayoutCell {
  return { ...cell, x: cell.x + x, y: cell.y + y };
}
function translateDrawing(item: { drawing: SavedDrawing; box: LayoutBox }, x: number, y: number) {
  return { drawing: item.drawing, box: { ...item.box, x: item.box.x + x, y: item.box.y + y } };
}
export function SpreadsheetSavedLayout({
  sheet,
  layout,
  start,
  rowCount,
  columnCount,
  zoom,
  selectedRange,
  selection,
  scrollPosition,
  onSelect,
  onGo,
}: {
  sheet: WorkSheet;
  layout: SavedSheetLayout;
  start: number;
  rowCount: number;
  columnCount: number;
  zoom: number;
  selectedRange: GridRange;
  selection: Point;
  scrollPosition: ScrollPosition;
  onSelect: (point: Point, extend?: boolean) => void;
  onGo: (range: GridRange) => void;
}) {
  const geometry = useMemo(() => sheetGeometry(sheet, layout), [sheet, layout]);
  const originalCells = useMemo(
    () => layoutPageCells(sheet, layout, geometry, start, rowCount, columnCount),
    [sheet, layout, geometry, start, rowCount, columnCount],
  );
  const scale = zoom / 100;
  const baseY = geometry.rows[start];
  const width = geometry.columns[Math.min(200, columnCount)] ?? 0;
  const height = geometry.rows[Math.min(10000, start + rowCount)] - baseY;
  const pageDrawings = useMemo(
    () =>
      layout.drawings.flatMap((drawing) => {
        const box = drawingBox(drawing, geometry);
        if (!box || (start > 0 && box.y + box.height <= baseY) || box.y >= baseY + height)
          return [];
        return [{ drawing, box: { ...box, y: box.y - baseY } }];
      }),
    [layout, geometry, baseY, height, start],
  );
  const shiftX = Math.max(0, -Math.min(0, ...pageDrawings.map((item) => item.box.x)));
  const shiftY =
    start === 0 ? Math.max(0, -Math.min(0, ...pageDrawings.map((item) => item.box.y))) : 0;
  const cells = useMemo(
    () => originalCells.map((cell) => translateCell(cell, shiftX, shiftY)),
    [originalCells, shiftX, shiftY],
  );
  const visibleDrawings = useMemo(
    () => pageDrawings.map((item) => translateDrawing(item, shiftX, shiftY)),
    [pageDrawings, shiftX, shiftY],
  );
  const canvasStyle = useMemo(
    () => ({
      width: (44 + width + shiftX) * scale,
      height: (24 + height + shiftY) * scale,
      overflow: "hidden" as const,
      backgroundColor: "#FFFFFF",
    }),
    [width, height, scale, shiftX, shiftY],
  );
  const verticalStyle = useMemo(
    () => ({ width: (44 + width + shiftX) * scale, flex: 1 }),
    [width, scale, shiftX],
  );
  const horizontal = useRef<ScrollView>(null),
    vertical = useRef<ScrollView>(null);
  const rememberX = useCallback(
    (event: { nativeEvent: { contentOffset: { x: number } } }) => {
      // RN Web can deliver a deferred scroll-end after this scene unmounts.
      // Its detached node reports zero; the retained position belongs to the
      // next scene and must no longer be updated by this one.
      if (horizontal.current) scrollPosition.x = event.nativeEvent.contentOffset.x;
    },
    [scrollPosition],
  );
  const rememberY = useCallback(
    (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      if (vertical.current) scrollPosition.y = event.nativeEvent.contentOffset.y;
    },
    [scrollPosition],
  );
  useLayoutEffect(() => {
    if (!isWeb) return;
    type WebScroll = ScrollView & { getScrollableNode(): HTMLElement };
    const xNode = (horizontal.current as WebScroll | null)?.getScrollableNode();
    const yNode = (vertical.current as WebScroll | null)?.getScrollableNode();
    const captureX = () => {
      if (xNode) scrollPosition.x = xNode.scrollLeft;
    };
    const captureY = () => {
      if (yNode) scrollPosition.y = yNode.scrollTop;
    };
    // RN Web throttles its synthetic scroll callback. Keep the owner current even
    // when a tab is hidden before that callback has been delivered.
    xNode?.addEventListener("scroll", captureX, { passive: true });
    yNode?.addEventListener("scroll", captureY, { passive: true });
    return () => {
      captureX();
      captureY();
      xNode?.removeEventListener("scroll", captureX);
      yNode?.removeEventListener("scroll", captureY);
    };
  }, [scrollPosition]);
  useLayoutEffect(() => {
    const target = `${selection.row}:${selection.column}`;
    if (scrollPosition.target !== target) {
      scrollPosition.target = target;
      scrollPosition.x = Math.max(
        0,
        (geometry.columns[selection.column] + shiftX) * scale - 44 * scale,
      );
      scrollPosition.y = Math.max(0, (geometry.rows[selection.row] - baseY - 24 + shiftY) * scale);
    }
    horizontal.current?.scrollTo({ x: scrollPosition.x, animated: false });
    vertical.current?.scrollTo({ y: scrollPosition.y, animated: false });
  }, [selection, scrollPosition, geometry, scale, baseY, shiftX, shiftY]);
  const { copy } = useCopyAction();
  const keyboard = useCallback(
    (event: {
      key: string;
      shiftKey: boolean;
      metaKey: boolean;
      ctrlKey: boolean;
      preventDefault(): void;
    }) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "c") {
        event.preventDefault();
        void copy(gridRangeTsv(sheet, selectedRange));
        return;
      }
      const point = moveLayoutPoint(selection, event.key, layout);
      if (!point) return;
      event.preventDefault();
      onGo({ first: event.shiftKey ? selectedRange.first : point, last: point });
    },
    [copy, sheet, selectedRange, selection, onGo, layout],
  );
  const webKeys = isWeb ? { onKeyDown: keyboard } : {};
  const rows = useMemo(
    () => Array.from({ length: rowCount }, (_, i) => start + i),
    [rowCount, start],
  );
  const columns = useMemo(() => Array.from({ length: columnCount }, (_, i) => i), [columnCount]);
  return (
    <View style={styles.root} testID="spreadsheet-saved-layout" {...webKeys}>
      <ScrollView
        ref={horizontal}
        horizontal
        style={styles.root}
        onScroll={rememberX}
        scrollEventThrottle={32}
      >
        <ScrollView
          ref={vertical}
          style={verticalStyle}
          onScroll={rememberY}
          scrollEventThrottle={32}
          testID="spreadsheet-layout-scroll"
        >
          <View style={canvasStyle}>
            {columns.map((column) => (
              <ColumnLabel
                key={column}
                column={column}
                x={geometry.columns[column] + shiftX}
                width={geometry.columns[column + 1] - geometry.columns[column]}
                scale={scale}
              />
            ))}
            {rows.map((row) => (
              <RowLabel
                key={row}
                row={row}
                y={geometry.rows[row] - baseY + shiftY}
                height={geometry.rows[row + 1] - geometry.rows[row]}
                scale={scale}
              />
            ))}
            {cells.map((cell) => (
              <SavedCell
                key={cell.address}
                cell={cell}
                sheet={sheet}
                scale={scale}
                selected={rangeIncludesCell(cell, selectedRange)}
                onSelect={onSelect}
              />
            ))}
            {visibleDrawings.map((item) => (
              <DrawingLayer
                key={item.drawing.id}
                drawing={item.drawing}
                box={item.box}
                scale={scale}
              />
            ))}
          </View>
        </ScrollView>
      </ScrollView>
    </View>
  );
}
function rangeIncludesCell(cell: LayoutCell, range: GridRange): boolean {
  return (
    cell.row <= Math.max(range.first.row, range.last.row) &&
    cell.endRow >= Math.min(range.first.row, range.last.row) &&
    cell.column <= Math.max(range.first.column, range.last.column) &&
    cell.endColumn >= Math.min(range.first.column, range.last.column)
  );
}
function ColumnLabel({
  column,
  x,
  width,
  scale,
}: {
  column: number;
  x: number;
  width: number;
  scale: number;
}) {
  const position = useMemo(
    () => ({
      position: "absolute" as const,
      left: (44 + x) * scale,
      top: 0,
      width: width * scale,
      height: 24 * scale,
    }),
    [x, width, scale],
  );
  return <Text style={[styles.label, position]}>{spreadsheetColumn(column)}</Text>;
}
function RowLabel({
  row,
  y,
  height,
  scale,
}: {
  row: number;
  y: number;
  height: number;
  scale: number;
}) {
  const position = useMemo(
    () => ({
      position: "absolute" as const,
      left: 0,
      top: (24 + y) * scale,
      width: 44 * scale,
      height: height * scale,
    }),
    [y, height, scale],
  );
  return <Text style={[styles.label, position]}>{row + 1}</Text>;
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, minWidth: 0 },
  cell: {
    overflow: "hidden",
    paddingHorizontal: 4,
    borderRightWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: "#D9D9D9",
  },
  selected: { ...StyleSheet.absoluteFillObject, borderWidth: 2, borderColor: theme.colors.accent },
  image: { width: "100%", height: "100%" },
  error: { color: theme.colors.palette.red[300], fontSize: theme.fontSize.sm },
  label: {
    color: "#444444",
    backgroundColor: "#EEEEEE",
    textAlign: "center",
    fontSize: 12,
    borderRightWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: "#D9D9D9",
  },
}));
