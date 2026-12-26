import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import type { ListRenderItemInfo, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Folder from "lucide-react-native/icons/folder";
import FolderOpen from "lucide-react-native/icons/folder-open";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { isNative, isWeb } from "@/constants/platform";
import type { Theme } from "@/styles/theme";
import { sizeLabel } from "./summary";
import type { ArchiveText } from "./strings";
import { treeKeyEffect, type TreeKey, type TreeRow } from "./tree-model";

const ROW_HEIGHT = isNative ? 44 : 36;
const INDENT = 14;
const ThemedChevronRight = withUnistyles(ChevronRight);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedFolder = withUnistyles(Folder);
const ThemedFolderOpen = withUnistyles(FolderOpen);
const muted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const keyOf = (row: TreeRow) => row.path;
const TREE_KEYS = new Set([
  "ArrowDown",
  "ArrowUp",
  "ArrowRight",
  "ArrowLeft",
  "Home",
  "End",
  "Enter",
  " ",
]);

interface RowProps {
  row: TreeRow;
  selected: boolean;
  expanded: boolean;
  text: ArchiveText;
  onPressRow: (row: TreeRow) => void;
  onFocusRow: (path: string) => void;
  register: (path: string, node: unknown) => void;
}

const ArchiveRow = memo(function ArchiveRow({
  row,
  selected,
  expanded,
  text,
  onPressRow,
  onFocusRow,
  register,
}: RowProps) {
  const press = useCallback(() => onPressRow(row), [onPressRow, row]);
  const focus = useCallback(() => onFocusRow(row.path), [onFocusRow, row.path]);
  const setRef = useCallback((node: unknown) => register(row.path, node), [register, row.path]);
  const state = useMemo(
    () => ({ selected, expanded: row.directory ? expanded : undefined }),
    [selected, expanded, row.directory],
  );
  const label = text(row.directory ? "archive.row.folder" : "archive.row.file", {
    path: row.path,
  });
  let chevron = null;
  let icon = <MaterialFileIcon fileName={row.name} size={16} />;
  if (row.directory) {
    chevron = expanded ? (
      <ThemedChevronDown size={14} uniProps={muted} />
    ) : (
      <ThemedChevronRight size={14} uniProps={muted} />
    );
    icon = expanded ? (
      <ThemedFolderOpen size={16} uniProps={muted} />
    ) : (
      <ThemedFolder size={16} uniProps={muted} />
    );
  }
  return (
    <Pressable
      {...(isWeb
        ? {
            role: "treeitem" as const,
            "aria-level": row.depth + 1,
            "aria-expanded": row.directory ? expanded : undefined,
            "aria-selected": selected,
          }
        : {})}
      ref={setRef}
      accessibilityRole={isWeb ? undefined : "button"}
      accessibilityLabel={label}
      accessibilityState={state}
      onPress={press}
      onFocus={focus}
      style={styles.row(row.depth * INDENT, selected)}
    >
      <View style={styles.lead}>{chevron}</View>
      {icon}
      <HighlightedText text={row.name} ranges={row.marks} style={styles.name} numberOfLines={1} />
      <Text style={styles.meta}>
        {row.directory ? String(row.childCount) : sizeLabel(row.member?.size ?? 0)}
      </Text>
    </Pressable>
  );
});

interface TreeWebKeyEvent {
  key: string;
  preventDefault(): void;
  stopPropagation(): void;
}

/**
 * The member list. Folders toggle on press and files select; the selected row is marked by
 * fill, state and (for folders) a rotating chevron. On the web the arrow, Home and End keys
 * move focus, Right/Left expand and collapse. Offsets are reported so the owner can keep
 * the scroll position across hide/show.
 */
export function ArchiveTree({
  rows,
  selectedPath,
  collapsed,
  text,
  onSelect,
  onToggle,
  initialOffset,
  onOffset,
  empty,
}: {
  rows: TreeRow[];
  selectedPath: string | undefined;
  collapsed: ReadonlySet<string>;
  text: ArchiveText;
  onSelect: (row: TreeRow) => void;
  onToggle: (path: string, expand: boolean) => void;
  initialOffset: number;
  onOffset: (y: number) => void;
  empty: () => React.ReactElement;
}) {
  const list = useRef<FlatList<TreeRow>>(null);
  const nodes = useRef(new Map<string, unknown>());
  const restored = useRef(false);
  const [activePath, setActivePath] = useState<string | undefined>();
  const focusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(focusTimer.current), []);

  const register = useCallback((path: string, node: unknown) => {
    if (node) nodes.current.set(path, node);
    else nodes.current.delete(path);
  }, []);
  const onPressRow = useCallback(
    (row: TreeRow) => {
      if (row.directory) onToggle(row.path, collapsed.has(row.path));
      else onSelect(row);
    },
    [collapsed, onSelect, onToggle],
  );
  const focusPath = useCallback(
    (path: string) => {
      const index = rows.findIndex((row) => row.path === path);
      if (index < 0) return;
      list.current?.scrollToIndex({ index, animated: false, viewPosition: 0.5 });
      clearTimeout(focusTimer.current);
      focusTimer.current = setTimeout(
        () => (nodes.current.get(path) as { focus?: () => void } | undefined)?.focus?.(),
        0,
      );
    },
    [rows],
  );
  const onKeyDown = useCallback(
    (event: TreeWebKeyEvent) => {
      if (!TREE_KEYS.has(event.key)) return;
      if (event.key === "Enter" || event.key === " ") {
        const row = rows.find((item) => item.path === activePath);
        if (!row) return;
        event.preventDefault();
        event.stopPropagation();
        onPressRow(row);
        return;
      }
      const effect = treeKeyEffect(rows, activePath, collapsed, event.key as TreeKey);
      if (!effect) return;
      event.preventDefault();
      event.stopPropagation();
      if (effect.type === "focus") focusPath(effect.path);
      else onToggle(effect.path, effect.expand);
    },
    [rows, activePath, collapsed, focusPath, onToggle, onPressRow],
  );
  const webKeys = isWeb ? { onKeyDown } : {};

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<TreeRow>) => (
      <ArchiveRow
        row={item}
        selected={selectedPath === item.path}
        expanded={!collapsed.has(item.path)}
        text={text}
        onPressRow={onPressRow}
        onFocusRow={setActivePath}
        register={register}
      />
    ),
    [selectedPath, collapsed, text, onPressRow, register],
  );
  const getItemLayout = useCallback(
    (_data: ArrayLike<TreeRow> | null | undefined, index: number) => ({
      length: ROW_HEIGHT,
      offset: ROW_HEIGHT * index,
      index,
    }),
    [],
  );
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (restored.current || !initialOffset) {
        restored.current = true;
        onOffset(event.nativeEvent.contentOffset.y);
      }
    },
    [initialOffset, onOffset],
  );
  const offset = useMemo(() => ({ x: 0, y: initialOffset }), [initialOffset]);
  const restore = useCallback(() => {
    if (!restored.current && rows.length) {
      restored.current = true;
      list.current?.scrollToOffset({ offset: initialOffset, animated: false });
    }
  }, [rows.length, initialOffset]);

  return (
    <View style={styles.list} {...webKeys} {...(isWeb ? { role: "tree" as const } : {})}>
      <FlatList
        ref={list}
        data={rows}
        extraData={selectedPath}
        keyExtractor={keyOf}
        renderItem={renderItem}
        getItemLayout={getItemLayout}
        ListEmptyComponent={empty}
        contentOffset={offset}
        onScroll={onScroll}
        scrollEventThrottle={32}
        onContentSizeChange={restore}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { flex: 1, minHeight: 0 },
  row: (indent: number, selected: boolean) => ({
    height: ROW_HEIGHT,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: theme.spacing[2],
    paddingLeft: theme.spacing[1] + indent,
    paddingRight: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: selected ? theme.colors.surface2 : "transparent",
  }),
  lead: { width: 14, alignItems: "center" as const },
  name: { flex: 1, minWidth: 0, color: theme.colors.foreground, fontSize: theme.fontSize.base },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
