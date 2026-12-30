import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { ICON_SIZE, type Theme } from "@/styles/theme";

const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedArrowUp = withUnistyles(ArrowUp);
const ThemedArrowDown = withUnistyles(ArrowDown);
const upIcon = <ThemedArrowUp size={ICON_SIZE.sm} uniProps={mutedColorMapping} />;
const downIcon = <ThemedArrowDown size={ICON_SIZE.sm} uniProps={mutedColorMapping} />;

export interface ReorderItem {
  key: string;
  label: string;
}

function ReorderRow({
  item,
  previous,
  next,
  onMove,
}: {
  item: ReorderItem;
  previous: string | undefined;
  next: string | undefined;
  onMove: (key: string, overKey: string) => void;
}) {
  const { t } = useTranslation();
  const up = useCallback(() => {
    if (previous) onMove(item.key, previous);
  }, [item.key, onMove, previous]);
  const down = useCallback(() => {
    if (next) onMove(item.key, next);
  }, [item.key, next, onMove]);
  return (
    <View style={styles.row} testID={`sidebar-reorder-row-${item.key}`}>
      <Text numberOfLines={1} style={styles.label}>
        {item.label}
      </Text>
      <Button
        variant="ghost"
        leftIcon={upIcon}
        onPress={up}
        disabled={!previous}
        accessibilityLabel={`${t("settings.appearance.sidebar.moveUp")}: ${item.label}`}
        testID={`sidebar-reorder-up-${item.key}`}
      />
      <Button
        variant="ghost"
        leftIcon={downIcon}
        onPress={down}
        disabled={!next}
        accessibilityLabel={`${t("settings.appearance.sidebar.moveDown")}: ${item.label}`}
        testID={`sidebar-reorder-down-${item.key}`}
      />
    </View>
  );
}

/** The way to reorder the bottom row without a mouse: every icon, in order, with move buttons. */
export function ReorderIconsSheet({
  visible,
  items,
  onMove,
  onClose,
}: {
  visible: boolean;
  items: readonly ReorderItem[];
  onMove: (key: string, overKey: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const header = useMemo<SheetHeader>(() => ({ title: t("quickAccess.reorderIcons") }), [t]);
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      testID="sidebar-reorder-sheet"
    >
      {items.map((item, index) => (
        <ReorderRow
          key={item.key}
          item={item}
          previous={items[index - 1]?.key}
          next={items[index + 1]?.key}
          onMove={onMove}
        />
      ))}
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  label: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
