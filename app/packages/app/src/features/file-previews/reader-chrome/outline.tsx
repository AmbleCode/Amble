import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Text, View, type ListRenderItemInfo } from "react-native";
import { PressHighlight } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { isNative } from "@/constants/platform";
import { iconMuted, ReaderIcon } from "./icons";
import {
  filterOutline,
  outlineSelectedIndex,
  type FilteredOutlineItem,
  type ReaderOutlineItem,
} from "./outline-model";
import { readerText } from "./strings";

const INDENT = 12;
const ROW_HEIGHT = isNative ? 44 : 36;
const ROW_HEIGHT_WITH_HINT = isNative ? 60 : 52;

const keyOf = (row: FilteredOutlineItem) => row.item.id;

interface RowProps {
  row: FilteredOutlineItem;
  selected: boolean;
  height: number;
  onSelect: (id: string) => void;
}

const OutlineRow = memo(function OutlineRow({ row, selected, height, onSelect }: RowProps) {
  const { item, marks } = row;
  const press = useCallback(() => onSelect(item.id), [onSelect, item.id]);
  const state = useMemo(() => ({ selected }), [selected]);
  const rowStyle = useMemo(
    () => [
      styles.row,
      { height, paddingLeft: 8 + (item.level ?? 0) * INDENT },
      selected && styles.selected,
    ],
    [height, item.level, selected],
  );
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={item.label}
      accessibilityState={state}
      onPress={press}
      style={rowStyle}
    >
      {selected ? (
        <ReaderIcon.Check size={14} uniProps={iconMuted} />
      ) : (
        <View style={styles.checkSlot} />
      )}
      <View style={styles.rowText}>
        <HighlightedText text={item.label} ranges={marks} style={styles.label} numberOfLines={1} />
        {item.hint ? (
          <Text style={styles.hint} numberOfLines={1}>
            {item.hint}
          </Text>
        ) : null}
      </View>
    </PressHighlight>
  );
});

/**
 * A scannable list of the document's own parts (headings, slides, chapters). The selected
 * row carries a check mark as well as a fill and `selected` state, and is scrolled into
 * view. An optional filter narrows by label with matching characters marked.
 */
export function ReaderOutlineList({
  items,
  selectedId,
  onSelect,
  filterable = false,
  testID,
}: {
  items: readonly ReaderOutlineItem[];
  selectedId?: string;
  onSelect: (id: string) => void;
  filterable?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const list = useRef<FlatList<FilteredOutlineItem>>(null);
  const rows = useMemo(() => filterOutline(items, query), [items, query]);
  const hasHints = useMemo(() => items.some((item) => item.hint), [items]);
  const height = hasHints ? ROW_HEIGHT_WITH_HINT : ROW_HEIGHT;
  const selectedIndex = outlineSelectedIndex(rows, selectedId);

  useEffect(() => {
    if (selectedIndex >= 0)
      list.current?.scrollToIndex({ index: selectedIndex, animated: false, viewPosition: 0.3 });
  }, [selectedIndex]);

  const getItemLayout = useCallback(
    (_data: ArrayLike<FilteredOutlineItem> | null | undefined, index: number) => ({
      length: height,
      offset: height * index,
      index,
    }),
    [height],
  );
  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<FilteredOutlineItem>) => (
      <OutlineRow
        row={item}
        selected={item.item.id === selectedId}
        height={height}
        onSelect={onSelect}
      />
    ),
    [selectedId, height, onSelect],
  );
  const empty = useCallback(
    () => <Text style={styles.hint}>{readerText(t, "readerChrome.outline.empty")}</Text>,
    [t],
  );

  return (
    <View style={styles.list} testID={testID ?? "reader-outline"}>
      {filterable ? (
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={readerText(t, "readerChrome.outline.filter")}
          clearAccessibilityLabel={readerText(t, "readerChrome.outline.filterClear")}
          style={styles.filter}
        />
      ) : null}
      <FlatList
        ref={list}
        accessibilityRole="list"
        data={rows}
        keyExtractor={keyOf}
        renderItem={renderItem}
        getItemLayout={getItemLayout}
        ListEmptyComponent={empty}
        extraData={selectedId}
      />
    </View>
  );
}

/** Wide-pane rail beside the content. */
export function ReaderOutlineRail(props: Parameters<typeof ReaderOutlineList>[0]) {
  return (
    <View style={styles.rail}>
      <ReaderOutlineList {...props} />
    </View>
  );
}

/**
 * Compact entry: a toolbar button that opens the outline in a sheet. Choosing an item
 * closes the sheet; the sheet is a sibling of the content, so opening it never remounts it.
 */
export function ReaderOutlineSheetButton({
  items,
  selectedId,
  onSelect,
  title,
  filterable = true,
}: {
  items: readonly ReaderOutlineItem[];
  selectedId?: string;
  onSelect: (id: string) => void;
  /** Sheet title, for example "Contents" or "Slides"; defaults to "Outline". */
  title?: string;
  filterable?: boolean;
}) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const open = useCallback(() => setVisible(true), []);
  const close = useCallback(() => setVisible(false), []);
  const choose = useCallback(
    (id: string) => {
      onSelect(id);
      setVisible(false);
    },
    [onSelect],
  );
  const label = title ?? readerText(t, "readerChrome.outline.open");
  const header = useMemo(
    () => ({ title: title ?? readerText(t, "readerChrome.outline.title") }),
    [t, title],
  );
  if (items.length === 0) return null;
  return (
    <>
      <ToolbarButton label={label} onPress={open} selected={visible} testID="reader-outline-open">
        <ReaderIcon.List size={16} uniProps={iconMuted} />
      </ToolbarButton>
      <AdaptiveModalSheet
        header={header}
        visible={visible}
        onClose={close}
        scrollable={false}
        snapPoints={SHEET_SNAP_POINTS}
        desktopHeight="70%"
        testID="reader-outline-sheet"
      >
        <ReaderOutlineList
          items={items}
          selectedId={selectedId}
          onSelect={choose}
          filterable={filterable}
        />
      </AdaptiveModalSheet>
    </>
  );
}

const SHEET_SNAP_POINTS = ["70%"];

const styles = StyleSheet.create((theme) => ({
  list: { flex: 1, minHeight: 0, gap: theme.spacing[2] },
  rail: {
    width: 240,
    flexShrink: 0,
    borderRightWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing[2],
  },
  filter: { maxWidth: "100%", flexGrow: 0, flexShrink: 0, flexBasis: "auto" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingRight: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  selected: { backgroundColor: theme.colors.surface2 },
  checkSlot: { width: 14 },
  rowText: { flex: 1, minWidth: 0 },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
