import { createElement, useCallback, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import History from "lucide-react-native/icons/rotate-ccw-clock";
import Search from "lucide-react-native/icons/search";
import { PressHighlight } from "@/components/ui/press-highlight";
import { getOverlayRoot } from "@/lib/overlay-root";
import { useElementBounds } from "@/lib/use-element-bounds";
import type { Theme } from "@/styles/theme";
import type { AddressRow } from "./use-address-field";

const ThemedSearch = withUnistyles(Search);
const ThemedHistory = withUnistyles(History);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const MIN_WIDTH = 320;

function keepFocus(event: MouseEvent) {
  // The field closes the list when it loses focus, so a press must not take it.
  event.preventDefault();
}

function Row({
  row,
  selected,
  onOpen,
}: {
  row: AddressRow;
  selected: boolean;
  onOpen: (url: string) => void;
}) {
  const press = useCallback(() => onOpen(row.url), [onOpen, row.url]);
  const Icon = row.search ? ThemedSearch : ThemedHistory;
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityState={selected ? SELECTED : UNSELECTED}
      onPress={press}
      style={selected ? styles.selectedRow : styles.row}
    >
      <Icon size={14} uniProps={mutedIcon} />
      <View style={styles.text}>
        <Text numberOfLines={1} style={styles.title}>
          {row.title}
        </Text>
        {row.detail ? (
          <Text numberOfLines={1} style={styles.detail}>
            {row.detail}
          </Text>
        ) : null}
      </View>
    </PressHighlight>
  );
}

const SELECTED = { selected: true };
const UNSELECTED = { selected: false };

/** Drawn in the overlay layer, above the page. */
export function AddressSuggestions({
  anchor,
  rows,
  active,
  onOpen,
}: {
  anchor: HTMLElement | null;
  rows: AddressRow[];
  active: number;
  onOpen: (url: string) => void;
}) {
  const { t } = useTranslation();
  const bounds = useElementBounds(anchor);
  if (!rows.length || !bounds) return null;
  return createPortal(
    createElement(
      "div",
      {
        onMouseDown: keepFocus,
        style: {
          position: "absolute",
          pointerEvents: "auto",
          left: bounds.left,
          top: bounds.top + bounds.height + 4,
          width: Math.max(bounds.width, MIN_WIDTH),
        },
      },
      <View style={styles.list} accessibilityLabel={t("browserPage.visited")}>
        {rows.map((row, index) => (
          <Row key={row.url} row={row} selected={index === active} onOpen={onOpen} />
        ))}
      </View>,
    ),
    getOverlayRoot(),
  );
}

const styles = StyleSheet.create((theme) => ({
  list: {
    paddingVertical: theme.spacing[1],
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    borderRadius: theme.borderRadius.lg,
    ...theme.shadow.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
  },
  selectedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    backgroundColor: theme.colors.surface2,
  },
  text: { flex: 1, minWidth: 0 },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
