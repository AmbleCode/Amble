import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FlatList, ScrollView, Text, View, type ListRenderItemInfo } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { WorkSheet } from "xlsx";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { CONTROL_HEIGHTS, controlHeightForLayout } from "@/components/ui/control-geometry";
import { FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { SpreadsheetEditing } from "./preview";
import { isNative, isWeb } from "@/constants/platform";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppActivelyVisible } from "@/hooks/use-app-visible";
import {
  ReaderHeader,
  ReaderFindBar,
  ReaderFindToggle,
  ReaderCopyButton,
  useReaderFind,
  useCopyAction,
  readerText,
} from "@/features/file-previews/reader-chrome";
import { SpreadsheetNameBox, useSpreadsheetNameBox } from "./name-box";
import { useSavedSpreadsheetLayout } from "./use-saved-layout";
import { SpreadsheetSavedLayout } from "./layout-view";
import { savedLayoutExtent } from "./layout-geometry";
import { layoutNoticeKey, sheetLayoutText } from "./layout-strings";
import type { SavedSheetLayout } from "./layout-types";
import {
  gridRangeAddress,
  gridRangeSummary,
  gridRangeTsv,
  inGridRange,
  populatedCells,
  moveGridPoint,
  type GridRange,
} from "./reading-tools";
import {
  readSpreadsheet,
  spreadsheetCell,
  spreadsheetColumn,
  spreadsheetColumnWidth,
  spreadsheetCellPresentation,
  spreadsheetRange,
  SpreadsheetPreviewError,
  type SpreadsheetDocument,
} from "./model";

const PAGE_ROWS = 100;
const rowKey = (row: number) => String(row);
interface Selection {
  row: number;
  column: number;
}
interface GridScrollPosition {
  x: number;
  y: number;
  target: string;
}

function useWorkbookScrollPosition(name: string, page: number) {
  const positions = useRef(new Map<string, GridScrollPosition>());
  return useMemo(() => {
    const key = `${name}:${page}`;
    const existing = positions.current.get(key);
    if (existing) return existing;
    const position = { x: 0, y: 0, target: "" };
    positions.current.set(key, position);
    return position;
  }, [name, page]);
}

export default function SpreadsheetViewer({
  bytes,
  filename,
  downloadAction,
  editing,
  decoderFilename,
}: {
  bytes: Uint8Array;
  filename: string;
  downloadAction: ReactNode;
  editing?: SpreadsheetEditing;
  decoderFilename?: string;
}) {
  const { t } = useTranslation();
  const result = useMemo(() => {
    try {
      return { document: readSpreadsheet(bytes, decoderFilename ?? filename), error: null };
    } catch (error) {
      return {
        document: null,
        error: error instanceof SpreadsheetPreviewError ? error.code : "SPREADSHEET_LOAD_FAILED",
      };
    }
  }, [bytes, filename, decoderFilename]);
  if (!result.document) {
    return (
      <View style={styles.container}>
        <ReaderHeader format={filename.split(/[\\/]/).at(-1)} tools={downloadAction} />
        <View style={styles.state} testID="spreadsheet-error">
          <Text style={styles.text}>
            {t(
              result.error === "SPREADSHEET_TOO_LARGE"
                ? "spreadsheet.tooLarge"
                : "spreadsheet.failed",
            )}
          </Text>
          <Text selectable style={styles.muted}>
            {result.error}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <WorkbookView
      key={filename}
      document={editing?.state.document ?? result.document}
      filename={filename}
      downloadAction={downloadAction}
      editing={editing}
      savedBytes={bytes}
      savedDocument={result.document}
      decoderFilename={decoderFilename}
    />
  );
}

function WorkbookView({
  document,
  filename,
  downloadAction,
  editing,
  savedBytes,
  savedDocument,
  decoderFilename,
}: {
  document: SpreadsheetDocument;
  filename: string;
  downloadAction: ReactNode;
  editing?: SpreadsheetEditing;
  savedBytes: Uint8Array;
  savedDocument: SpreadsheetDocument;
  decoderFilename?: string;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(document.names[0]);
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<Selection>({ row: 0, column: 0 });
  const [anchor, setAnchor] = useState<Selection>({ row: 0, column: 0 });
  const [finding, setFinding] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState<"reading" | "layout">("reading");
  const scrollPosition = useWorkbookScrollPosition(name, page);
  const active = useRetainedPanelActive();
  const visible = useAppActivelyVisible();
  const saved = useSavedSpreadsheetLayout(
    savedBytes,
    savedDocument,
    decoderFilename ?? filename,
    active && visible && viewMode === "layout",
  );
  const sheetLayout = saved?.layout?.sheets.get(name);
  const layoutScroll = useWorkbookScrollPosition(`${name}:layout`, page);
  if (!document.names.includes(name)) {
    setName(document.names[0]);
    setPage(0);
    setSelection({ row: 0, column: 0 });
    setAnchor({ row: 0, column: 0 });
  }
  const sheet = document.workbook.Sheets[name] ?? document.workbook.Sheets[document.names[0]];
  const range = useMemo(() => {
    const current = spreadsheetRange(sheet);
    return viewMode === "layout" && sheetLayout
      ? { ...current, ...savedLayoutExtent(sheet, sheetLayout, current.rows, current.columns) }
      : current;
  }, [sheet, sheetLayout, viewMode]);
  const modes = useMemo(
    () => [
      { value: "reading" as const, label: sheetLayoutText(t, "spreadsheetLayout.reading") },
      { value: "layout" as const, label: sheetLayoutText(t, "spreadsheetLayout.layout") },
    ],
    [t],
  );
  const fidelity = useMemo(
    () => [
      t(editing ? "spreadsheet.editNote" : "spreadsheet.readOnly"),
      sheetLayoutText(t, "spreadsheetLayout.fidelity"),
      ...[...(saved?.layout?.notices ?? []), ...(sheetLayout?.notices ?? [])].map((code) =>
        sheetLayoutText(t, layoutNoticeKey(code)),
      ),
    ],
    [editing, t, saved, sheetLayout],
  );
  const start = page * PAGE_ROWS;
  const end = Math.min(start + PAGE_ROWS, range.rows);
  const selected = spreadsheetCell(sheet, selection.row, selection.column);
  const selectedRange = useMemo(() => ({ first: anchor, last: selection }), [anchor, selection]);
  const rangeAddress = gridRangeAddress(selectedRange);
  const summary = useMemo(
    () =>
      active && visible && rangeAddress.includes(":")
        ? gridRangeSummary(populatedCells(sheet), selectedRange)
        : null,
    [rangeAddress, sheet, selectedRange, active, visible],
  );
  const searchCells = useMemo(
    () =>
      finding && active && visible
        ? document.names.flatMap((sheetName) =>
            populatedCells(document.workbook.Sheets[sheetName]).map((entry) => ({
              point: entry.point,
              address: entry.address,
              cell: entry.cell,
              sheetName,
            })),
          )
        : [],
    [document, finding, active, visible],
  );
  const findSource = useMemo(
    () =>
      finding
        ? {
            count: searchCells.length,
            id: (index: number) => `${searchCells[index].sheetName}:${searchCells[index].address}`,
            read: (index: number) => {
              const entry = searchCells[index];
              const cell = spreadsheetCell(
                document.workbook.Sheets[entry.sheetName],
                entry.point.row,
                entry.point.column,
              );
              return `${cell.text}${cell.formula ? `\n${cell.formula}` : ""}`;
            },
          }
        : null,
    [document, finding, searchCells],
  );
  const find = useReaderFind({ source: findSource, enabled: active && visible });
  const { open: findOpen, closeFind, openFind } = find;
  const toggleFind = useCallback(() => {
    setFinding(true);
    if (findOpen) closeFind();
    else openFind();
  }, [findOpen, closeFind, openFind]);
  const go = useCallback((nextRange: GridRange, sheetName?: string) => {
    if (sheetName) setName(sheetName);
    setAnchor(nextRange.first);
    setSelection(nextRange.last);
    setPage(Math.floor(nextRange.last.row / PAGE_ROWS));
  }, []);
  const nameBox = useSpreadsheetNameBox({ address: rangeAddress, names: document.names, onGo: go });
  const select = useCallback((nextPoint: Selection, extend = false) => {
    setSelection(nextPoint);
    if (!extend) setAnchor(nextPoint);
  }, []);
  const copySelection = useCallback(
    () => gridRangeTsv(sheet, selectedRange),
    [sheet, selectedRange],
  );
  useEffect(() => {
    if (!find.currentMatch || !active || !visible) return;
    const match = searchCells[find.currentMatch.itemIndex];
    if (!match) return;
    setName(match.sheetName);
    setAnchor(match.point);
    setSelection(match.point);
    setPage(Math.floor(match.point.row / PAGE_ROWS));
  }, [active, visible, find.currentMatch, searchCells]);
  const zoomDisplay = useMemo(() => ({ label: `${zoom}%` }), [zoom]);
  const selectSheet = useCallback((next: string) => {
    setName(next);
    setPage(0);
    setSelection({ row: 0, column: 0 });
    setAnchor({ row: 0, column: 0 });
  }, []);
  const previous = useCallback(() => setPage((current) => current - 1), []);
  const next = useCallback(() => setPage((current) => current + 1), []);
  const editCell = useCallback(
    (input: string) => editing?.model.edit(name, selected.address, input),
    [editing, name, selected.address],
  );
  const reload = useCallback(() => {
    if (!editing) return;
    void (async () => {
      if (
        !editing.state.modified ||
        (await confirmDialog({
          title: t("panels.file.editor.reloadTitle"),
          message: t("panels.file.editor.reloadMessage"),
          confirmLabel: t("panels.file.editor.reload"),
          destructive: true,
        }))
      )
        editing.onReload();
    })();
  }, [editing, t]);
  if (!active || !visible) return null;
  return (
    <View style={styles.container} testID="spreadsheet-preview">
      <ReaderHeader
        format={filename.split(/[\\/]/).at(-1)}
        fidelityKind="saved-values"
        fidelityDetails={fidelity}
        tools={
          <>
            <WorkbookEditingActions editing={editing} onReload={reload} />
            <SegmentedControl
              options={modes}
              value={viewMode}
              onValueChange={setViewMode}
              size={isNative ? "md" : "sm"}
              testID="spreadsheet-view-mode"
            />
            <ReaderFindToggle open={find.open} onToggle={toggleFind} />
            <ReaderCopyButton
              getText={copySelection}
              label={t("spreadsheetReader.copyRange", { defaultValue: "Copy selected cells" })}
            />
            <SelectField
              label={t("spreadsheet.zoom")}
              value={zoom}
              selectedDisplay={zoomDisplay}
              options={zoomOptions}
              onChange={setZoom}
              placeholder="100%"
              emptyText=""
              field={false}
              size={isNative ? "md" : "sm"}
              searchable={false}
              testID="spreadsheet-zoom"
            />
            {downloadAction}
          </>
        }
      />
      {find.open ? (
        <ReaderFindBar
          {...find}
          onChangeQuery={find.setQuery}
          onNext={find.next}
          onPrevious={find.previous}
          onClose={find.closeFind}
          onRetry={find.retry}
        />
      ) : null}
      <WorkbookFormulaBar
        nameBox={nameBox}
        name={name}
        selected={selected}
        editing={editing}
        onEdit={editCell}
      />
      {editing?.state.error ? (
        <Text accessibilityRole="alert" style={styles.notice}>
          {t(editing.state.conflict ? "spreadsheet.conflict" : "spreadsheet.editFailed")} (
          {editing.state.error})
        </Text>
      ) : null}
      {range.limited ? <Text style={styles.notice}>{t("spreadsheet.limited")}</Text> : null}
      <WorkbookLayoutNotices mode={viewMode} saved={saved} />
      <WorkbookCanvas
        mode={viewMode}
        layout={sheetLayout}
        sheet={sheet}
        start={start}
        columns={range.columns}
        rows={range.rows}
        editing={Boolean(editing)}
        selection={selection}
        selectedRange={selectedRange}
        zoom={zoom}
        readingScroll={scrollPosition}
        layoutScroll={layoutScroll}
        onSelect={select}
        onGo={go}
        name={name}
        page={page}
      />
      <WorkbookFooter
        names={document.names}
        name={name}
        onSelect={selectSheet}
        summary={summary}
        rows={range.rows}
        start={start}
        end={end}
        page={page}
        onPrevious={previous}
        onNext={next}
      />
    </View>
  );
}
function WorkbookLayoutNotices({
  mode,
  saved,
}: {
  mode: "layout" | "reading";
  saved: ReturnType<typeof useSavedSpreadsheetLayout>;
}) {
  const { t } = useTranslation();
  if (mode !== "layout") return null;
  if (!saved)
    return (
      <Text style={styles.notice} accessibilityLiveRegion="polite">
        {sheetLayoutText(t, "spreadsheetLayout.loading")}
      </Text>
    );
  if (saved.code)
    return (
      <Text style={styles.notice} accessibilityRole="alert">
        {sheetLayoutText(t, "spreadsheetLayout.failed")} ({saved.code})
      </Text>
    );
  return null;
}
function WorkbookCanvas({
  mode,
  layout,
  sheet,
  start,
  columns,
  rows,
  editing,
  selection,
  selectedRange,
  zoom,
  readingScroll,
  layoutScroll,
  onSelect,
  onGo,
  name,
  page,
}: {
  mode: "layout" | "reading";
  layout: SavedSheetLayout | undefined;
  sheet: WorkSheet;
  start: number;
  columns: number;
  rows: number;
  editing: boolean;
  selection: Selection;
  selectedRange: GridRange;
  zoom: number;
  readingScroll: GridScrollPosition;
  layoutScroll: GridScrollPosition;
  onSelect: (selection: Selection, extend?: boolean) => void;
  onGo: (range: GridRange) => void;
  name: string;
  page: number;
}) {
  const { t } = useTranslation();
  if (rows === 0)
    return (
      <View style={styles.state}>
        <Text style={styles.muted}>{t("spreadsheet.empty")}</Text>
      </View>
    );
  if (mode === "layout" && layout)
    return (
      <SpreadsheetSavedLayout
        key={`${name}:${page}:layout`}
        sheet={sheet}
        layout={layout}
        start={start}
        rowCount={Math.min(PAGE_ROWS, Math.max(rows, selection.row + 1) - start)}
        columnCount={Math.max(columns, selection.column + 1)}
        zoom={zoom}
        selectedRange={selectedRange}
        selection={selection}
        scrollPosition={layoutScroll}
        onSelect={onSelect}
        onGo={onGo}
      />
    );
  return (
    <SpreadsheetGrid
      key={`${name}:${page}`}
      sheet={sheet}
      start={start}
      columnCount={editing ? columns : Math.max(columns, selection.column + 1)}
      rowCount={
        editing ? PAGE_ROWS : Math.min(PAGE_ROWS, Math.max(rows, selection.row + 1) - start)
      }
      includeBlankColumns={Boolean(editing)}
      selection={selection}
      scrollPosition={readingScroll}
      zoom={zoom}
      selectedRange={selectedRange}
      onSelect={onSelect}
      onGo={onGo}
    />
  );
}
function WorkbookFormulaBar({
  nameBox,
  name,
  selected,
  editing,
  onEdit,
}: {
  nameBox: ReturnType<typeof useSpreadsheetNameBox>;
  name: string;
  selected: ReturnType<typeof spreadsheetCell>;
  editing?: SpreadsheetEditing;
  onEdit(input: string): void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.formulaBar} testID="spreadsheet-selection">
      <SpreadsheetNameBox state={nameBox} />
      <Text accessibilityElementsHidden style={styles.fx}>
        ƒx
      </Text>
      {editing ? (
        <View style={styles.cellEditor}>
          <FormTextInput
            key={`${name}:${selected.address}`}
            resetKey={editing.state.inputRevision}
            initialValue={editing.model.input(name, selected.address)}
            onChangeText={onEdit}
            editable={editing.enabled && !editing.state.saving}
            accessibilityLabel={t("spreadsheet.cellValue", { address: selected.address })}
            autoCorrect={false}
            autoCapitalize="none"
            size={isNative ? "md" : "sm"}
          />
        </View>
      ) : (
        <ScrollView style={styles.formulaValue}>
          <Text selectable style={styles.text}>
            {selected.formula ?? selected.text}
          </Text>
          {selected.formula ? (
            <Text selectable style={styles.muted}>
              {selected.text}
            </Text>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const zoomOptions = [50, 75, 100, 125, 150, 200].map((value) => ({
  id: String(value),
  value,
  label: `${value}%`,
}));

function WorkbookEditingActions({
  editing,
  onReload,
}: {
  editing?: SpreadsheetEditing;
  onReload(): void;
}) {
  const { t } = useTranslation();
  if (!editing) return null;
  return (
    <>
      <StatusBadge
        label={t(editing.state.modified ? "spreadsheet.unsaved" : "spreadsheet.editable")}
        variant={editing.state.modified ? "warning" : "muted"}
      />
      <Button
        variant="outline"
        size={isNative ? "md" : "sm"}
        onPress={onReload}
        disabled={editing.state.saving || !editing.enabled}
      >
        {t("panels.file.editor.reload")}
      </Button>
      <Button
        size={isNative ? "md" : "sm"}
        onPress={editing.model.save}
        loading={editing.state.saving}
        disabled={!editing.enabled || !editing.state.modified || editing.state.conflict}
      >
        {t("spreadsheet.saveChanges")}
      </Button>
    </>
  );
}

function SheetTab({
  name,
  selected,
  onSelect,
}: {
  name: string;
  selected: boolean;
  onSelect: (name: string) => void;
}) {
  const press = useCallback(() => onSelect(name), [name, onSelect]);
  const state = useMemo(() => ({ selected }), [selected]);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={name}
      accessibilityState={state}
      aria-selected={selected}
      onPress={press}
      style={[styles.sheetTab, selected && styles.selectedTab]}
    >
      <Text style={styles.text}>{name}</Text>
    </Pressable>
  );
}

const SpreadsheetCell = memo(function SpreadsheetCell({
  sheet,
  row,
  column,
  selected,
  onSelect,
  width,
  zoom,
}: {
  sheet: WorkSheet;
  row: number;
  column: number;
  selected: boolean;
  onSelect: (selection: Selection, extend?: boolean) => void;
  width: number;
  zoom: number;
}) {
  const cell = spreadsheetCell(sheet, row, column);
  const { fill, numeric } = spreadsheetCellPresentation(sheet, row, column);
  const geometry = useMemo(
    () => ({
      width,
      minHeight:
        ((isNative ? controlHeightForLayout("md", false) : controlHeightForLayout("sm", true)) *
          zoom) /
        100,
      backgroundColor: fill,
    }),
    [width, zoom, fill],
  );
  const press = useCallback(
    (event: { nativeEvent: object }) =>
      onSelect(
        { row, column },
        "shiftKey" in event.nativeEvent && event.nativeEvent.shiftKey === true,
      ),
    [row, column, onSelect],
  );
  const state = useMemo(() => ({ selected }), [selected]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${cell.address}: ${cell.text}`}
      accessibilityState={state}
      aria-pressed={selected}
      onPress={press}
      style={[styles.cell, geometry]}
    >
      {selected ? <View pointerEvents="none" style={styles.selectedCell} /> : null}
      <Text numberOfLines={1} style={[styles.text, styles.cellText(zoom, numeric, fill)]}>
        {cell.text}
      </Text>
    </Pressable>
  );
});

function WorkbookFooter({
  names,
  name,
  onSelect,
  summary,
  rows,
  start,
  end,
  page,
  onPrevious,
  onNext,
}: {
  names: string[];
  name: string;
  onSelect(name: string): void;
  summary: ReturnType<typeof gridRangeSummary> | null;
  rows: number;
  start: number;
  end: number;
  page: number;
  onPrevious(): void;
  onNext(): void;
}) {
  const { t } = useTranslation();
  const tabKeys = useCallback(
    (event: {
      key: string;
      currentTarget: HTMLElement;
      target: EventTarget;
      preventDefault(): void;
    }) => {
      const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
      const index = tabs.indexOf(event.target as HTMLElement);
      if (index < 0) return;
      let nextIndex: number;
      if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") nextIndex = (index + tabs.length - 1) % tabs.length;
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = tabs.length - 1;
      else return;
      event.preventDefault();
      tabs[nextIndex].focus();
      onSelect(names[nextIndex]);
    },
    [names, onSelect],
  );
  const webTabs = isWeb ? { onKeyDown: tabKeys } : {};
  return (
    <View style={styles.footer}>
      <View
        accessibilityRole="tablist"
        accessibilityLabel={t("spreadsheetReader.sheets", { defaultValue: "Worksheets" })}
        {...webTabs}
      >
        <ScrollView horizontal style={styles.sheets} contentContainerStyle={styles.sheetTabs}>
          {names.map((sheetName) => (
            <SheetTab
              key={sheetName}
              name={sheetName}
              selected={sheetName === name}
              onSelect={onSelect}
            />
          ))}
        </ScrollView>
      </View>
      {summary ? (
        <Text style={styles.muted} accessibilityLiveRegion="polite">
          {t("spreadsheetReader.summary", {
            defaultValue: "Saved values · Count {{count}} · Sum {{sum}} · Average {{average}}",
            count: summary.count,
            sum: summary.numericCount ? (summary.sum ?? "—") : "—",
            average: summary.average ?? "—",
          })}
        </Text>
      ) : null}
      {summary && summary.numericCount > 0 && summary.sum === null ? (
        <Text style={styles.formulaNote}>
          {t("spreadsheetReader.summaryOverflow", {
            defaultValue: "Sum exceeds the numeric range",
          })}
        </Text>
      ) : null}
      {rows > PAGE_ROWS ? (
        <View style={styles.status}>
          <Text style={styles.muted}>
            {t("spreadsheet.rows", { start: start + 1, end, count: rows })}
          </Text>
          <View style={styles.paging}>
            <Button
              variant="ghost"
              size={isNative ? "md" : "sm"}
              disabled={page === 0}
              onPress={onPrevious}
            >
              {t("spreadsheet.previous")}
            </Button>
            <Button
              variant="ghost"
              size={isNative ? "md" : "sm"}
              disabled={end >= rows}
              onPress={onNext}
            >
              {t("spreadsheet.next")}
            </Button>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function SpreadsheetGrid({
  sheet,
  start,
  columnCount,
  rowCount,
  includeBlankColumns,
  selectedRange,
  selection,
  scrollPosition,
  onSelect,
  onGo,
  zoom,
}: {
  sheet: WorkSheet;
  start: number;
  columnCount: number;
  rowCount: number;
  includeBlankColumns: boolean;
  selectedRange: GridRange;
  selection: Selection;
  scrollPosition: GridScrollPosition;
  onSelect: (selection: Selection, extend?: boolean) => void;
  onGo(range: GridRange): void;
  zoom: number;
}) {
  const { t } = useTranslation();
  const { copy, outcome } = useCopyAction();
  const list = useRef<FlatList<number>>(null);
  const horizontal = useRef<ScrollView>(null);
  const [rowHeight, setRowHeight] = useState(0);
  const rememberVertical = useCallback(
    (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      scrollPosition.y = event.nativeEvent.contentOffset.y;
    },
    [scrollPosition],
  );
  const rememberHorizontal = useCallback(
    (event: { nativeEvent: { contentOffset: { x: number } } }) => {
      scrollPosition.x = event.nativeEvent.contentOffset.x;
    },
    [scrollPosition],
  );
  const keyDown = useCallback(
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
      const nextPoint = moveGridPoint(selection, event.key);
      if (!nextPoint) return;
      event.preventDefault();
      onGo({ first: event.shiftKey ? selectedRange.first : nextPoint, last: nextPoint });
    },
    [selection, selectedRange, onGo, sheet, copy],
  );
  const webKeys = isWeb ? { onKeyDown: keyDown } : {};
  const measureRow = useCallback(
    (event: { nativeEvent: { layout: { height: number } } }) =>
      setRowHeight(event.nativeEvent.layout.height),
    [],
  );
  const rows = useMemo(
    () => Array.from({ length: Math.max(0, rowCount) }, (_, i) => start + i),
    [start, rowCount],
  );
  const columns = useMemo(
    () =>
      Array.from({ length: Math.max(includeBlankColumns ? 26 : 1, columnCount) }, (_, i) => ({
        index: i,
        width: (spreadsheetColumnWidth(sheet, i) * zoom) / 100,
      })),
    [columnCount, includeBlankColumns, sheet, zoom],
  );
  const gutterStyle = useMemo(
    () => ({
      width: (44 * zoom) / 100,
      minHeight:
        ((isNative ? controlHeightForLayout("md", false) : controlHeightForLayout("sm", true)) *
          zoom) /
        100,
    }),
    [zoom],
  );
  const listStyle = useMemo(
    () => ({ width: (44 * zoom) / 100 + columns.reduce((sum, column) => sum + column.width, 0) }),
    [columns, zoom],
  );
  useEffect(() => {
    if (!rowHeight || selection.row < start || selection.row >= start + rowCount) return;
    const target = `${selection.row}:${selection.column}`;
    if (scrollPosition.target !== target) {
      scrollPosition.target = target;
      scrollPosition.y = Math.max(0, (selection.row - start - 2) * rowHeight);
      const left = columns
        .slice(0, selection.column)
        .reduce((sum, column) => sum + column.width, 0);
      scrollPosition.x = Math.max(0, left - gutterStyle.width);
    }
    list.current?.scrollToOffset({ offset: scrollPosition.y, animated: false });
    horizontal.current?.scrollTo({ x: scrollPosition.x, animated: false });
  }, [selection, start, rowCount, rowHeight, columns, gutterStyle.width, scrollPosition]);
  const header = useCallback(
    () => <SpreadsheetHeader columns={columns} gutterStyle={gutterStyle} />,
    [columns, gutterStyle],
  );
  const renderRow = useCallback(
    ({ item: row }: ListRenderItemInfo<number>) => (
      <View style={styles.row} onLayout={row === start ? measureRow : undefined}>
        <Text style={[styles.cell, styles.rowNumber, styles.header, gutterStyle]}>{row + 1}</Text>
        {columns.map((column) => (
          <SpreadsheetCell
            key={column.index}
            sheet={sheet}
            row={row}
            column={column.index}
            width={column.width}
            zoom={zoom}
            selected={inGridRange({ row, column: column.index }, selectedRange)}
            onSelect={onSelect}
          />
        ))}
      </View>
    ),
    [columns, gutterStyle, onSelect, selectedRange, sheet, zoom, start, measureRow],
  );
  return (
    <>
      <ScrollView
        ref={horizontal}
        onScroll={rememberHorizontal}
        scrollEventThrottle={16}
        horizontal
        style={styles.grid}
        contentContainerStyle={styles.gridContent}
        {...webKeys}
      >
        <FlatList
          ref={list}
          onScroll={rememberVertical}
          scrollEventThrottle={16}
          style={listStyle}
          data={rows}
          keyExtractor={rowKey}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={5}
          stickyHeaderIndices={stickyHeaders}
          ListHeaderComponent={header}
          renderItem={renderRow}
        />
      </ScrollView>
      {outcome ? (
        <Text style={styles.formulaNote} accessibilityLiveRegion="polite">
          {readerText(t, `readerChrome.copy.${outcome.status}`)}
        </Text>
      ) : null}
    </>
  );
}
const stickyHeaders = [0];

function SpreadsheetHeader({
  columns,
  gutterStyle,
}: {
  columns: { index: number; width: number }[];
  gutterStyle: { width: number; minHeight: number };
}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.cell, styles.rowNumber, styles.header, gutterStyle]} />
      {columns.map((column) => (
        <ColumnHeader key={column.index} column={column} />
      ))}
    </View>
  );
}
function ColumnHeader({ column }: { column: { index: number; width: number } }) {
  const width = useMemo(() => ({ width: column.width }), [column.width]);
  return <Text style={[styles.cell, styles.header, width]}>{spreadsheetColumn(column.index)}</Text>;
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0, minWidth: 0, backgroundColor: theme.colors.surface0 },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: theme.spacing[1] },
  toolbarActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    marginLeft: "auto",
    maxWidth: "100%",
  },
  formulaBar: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    minHeight: CONTROL_HEIGHTS.sm,
    paddingVertical: theme.spacing[1],
  },
  address: {
    width: 64,
    textAlign: "center",
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    borderRightWidth: 1,
    borderRightColor: theme.colors.border,
  },
  fx: {
    paddingHorizontal: theme.spacing[3],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontStyle: "italic",
  },
  formulaValue: { flexGrow: 1, flexShrink: 1, minWidth: 0, maxHeight: 100 },
  cellEditor: { flex: 1, minWidth: 0, paddingRight: theme.spacing[2] },
  paging: {
    flexDirection: "row",
    flexWrap: "wrap",
    maxWidth: "100%",
    gap: theme.spacing[2],
    marginLeft: "auto",
  },
  sheets: {
    flexGrow: 0,
    flexShrink: 0,
    minWidth: 0,
  },
  sheetTabs: { gap: theme.spacing[1], padding: theme.spacing[1] },
  sheetTab: {
    minHeight: isNative ? CONTROL_HEIGHTS.md : CONTROL_HEIGHTS.sm,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  selectedTab: {
    backgroundColor: theme.colors.surface2,
    borderBottomColor: theme.colors.foreground,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  status: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    paddingHorizontal: theme.spacing[2],
    gap: theme.spacing[1],
  },
  formulaNote: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
  notice: {
    padding: theme.spacing[2],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  grid: { flex: 1, minHeight: 0 },
  gridContent: { flexGrow: 1 },
  row: { flexDirection: "row" },
  cell: {
    minHeight: isNative ? CONTROL_HEIGHTS.md : CONTROL_HEIGHTS.sm,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  rowNumber: { textAlign: "right", color: theme.colors.foregroundMuted },
  header: {
    backgroundColor: theme.colors.surface1,
    fontWeight: theme.fontWeight.normal,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  selectedCell: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2,
    borderColor: theme.colors.accent,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  cellText: (zoom: number, numeric: boolean, fill: string | undefined) => {
    const lightFill =
      !fill ||
      parseInt(fill.slice(1, 3), 16) * 0.299 +
        parseInt(fill.slice(3, 5), 16) * 0.587 +
        parseInt(fill.slice(5, 7), 16) * 0.114 >
        150;
    return {
      fontSize: (theme.fontSize.sm * zoom) / 100,
      textAlign: numeric ? ("right" as const) : ("left" as const),
      ...(fill
        ? { color: lightFill ? theme.colors.palette.zinc[900] : theme.colors.palette.white }
        : {}),
    };
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[4],
    gap: theme.spacing[2],
  },
}));
