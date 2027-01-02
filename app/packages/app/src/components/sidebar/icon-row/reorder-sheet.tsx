import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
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
  onBar,
  onMove,
  onShowOnBar,
}: {
  item: ReorderItem;
  previous: string | undefined;
  next: string | undefined;
  onBar: boolean;
  onMove: (key: string, overKey: string) => void;
  onShowOnBar: (key: string, shown: boolean) => void;
}) {
  const { t } = useTranslation();
  const up = useCallback(() => {
    if (previous) onMove(item.key, previous);
  }, [item.key, onMove, previous]);
  const down = useCallback(() => {
    if (next) onMove(item.key, next);
  }, [item.key, next, onMove]);
  const show = useCallback(
    (shown: boolean) => onShowOnBar(item.key, shown),
    [item.key, onShowOnBar],
  );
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
      <Switch
        value={onBar}
        onValueChange={show}
        accessibilityLabel={t("quickAccess.showOnBar", { name: item.label })}
        testID={`sidebar-reorder-pin-${item.key}`}
      />
    </View>
  );
}

/**
 * The bottom row, edited without a mouse: every icon in order, with move buttons and a switch for
 * whether it sits on the bar or behind More.
 */
export function ReorderIconsSheet({
  visible,
  items,
  inMore,
  onMove,
  onShowOnBar,
  onClose,
}: {
  visible: boolean;
  items: readonly ReorderItem[];
  inMore: ReadonlySet<string>;
  onMove: (key: string, overKey: string) => void;
  onShowOnBar: (key: string, shown: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const header = useMemo<SheetHeader>(() => ({ title: t("quickAccess.customizeBar") }), [t]);
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      testID="sidebar-reorder-sheet"
    >
      <Text style={styles.hint}>{t("quickAccess.customizeBarHint")}</Text>
      {items.map((item, index) => (
        <ReorderRow
          key={item.key}
          item={item}
          previous={items[index - 1]?.key}
          next={items[index + 1]?.key}
          onBar={!inMore.has(item.key)}
          onMove={onMove}
          onShowOnBar={onShowOnBar}
        />
      ))}
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  label: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
