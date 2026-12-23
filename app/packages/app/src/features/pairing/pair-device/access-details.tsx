import Check from "lucide-react-native/icons/check";
import Minus from "lucide-react-native/icons/minus";
import Square from "lucide-react-native/icons/square";
import SquareCheck from "lucide-react-native/icons/square-check";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import type { Theme } from "@/styles/theme";

/** The opened device row: what it may do, then facts about it, as one block. */
export interface AccessItem {
  label: string;
  allowed: boolean;
  /** The name the computer uses for it, shown small under the words. */
  raw?: string;
}

export interface DeviceFact {
  label: string;
  value: string;
}

const AllowedIcon = withUnistyles(Check, (theme: Theme) => ({ color: theme.colors.foreground }));
const DeniedIcon = withUnistyles(Minus, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** Below this a second column would squeeze the words, so the grid is one column. */
const TWO_COLUMN_MIN_WIDTH = 300;

/** `connected.accounts` is a cell id, not a name the computer uses. */
const showsRaw = (item: AccessItem) => !!item.raw && item.raw !== "connected.accounts";

interface CellEditing {
  disabled: boolean;
  onToggle: (raw: string) => void;
}

function AccessCell({
  item,
  width,
  editing,
}: {
  item: AccessItem;
  width: "50%" | "100%";
  editing?: CellEditing;
}) {
  const { t } = useTranslation();
  const style = useMemo(
    () => [styles.cell, editing && styles.editableCell, { width }],
    [width, editing],
  );
  const onToggle = editing?.onToggle;
  const toggle = useCallback(() => {
    if (item.raw) onToggle?.(item.raw);
  }, [onToggle, item.raw]);
  const disabled = editing?.disabled ?? false;
  const state = useMemo(() => ({ checked: item.allowed, disabled }), [item.allowed, disabled]);
  if (editing)
    return (
      <PressHighlight
        style={style}
        highlightStyle={styles.cellPressed}
        accessibilityRole="checkbox"
        accessibilityLabel={item.label}
        accessibilityState={state}
        aria-checked={item.allowed}
        disabled={disabled}
        onPress={toggle}
        testID={`access-cell-${item.raw}`}
      >
        {item.allowed ? <CheckedIcon size={20} /> : <UncheckedIcon size={20} />}
        <View style={styles.cellText}>
          <Text style={styles.value}>{item.label}</Text>
          {showsRaw(item) ? <Text style={styles.raw}>{item.raw}</Text> : null}
        </View>
      </PressHighlight>
    );
  return (
    <View
      style={style}
      accessible
      accessibilityLabel={t(item.allowed ? "deviceList.allowedName" : "deviceList.notAllowedName", {
        name: item.label,
      })}
      testID={item.raw ? `access-cell-${item.raw}` : undefined}
    >
      {item.allowed ? <AllowedIcon size={16} /> : <DeniedIcon size={16} />}
      <View style={styles.cellText}>
        <Text style={item.allowed ? styles.value : styles.label}>{item.label}</Text>
        {showsRaw(item) ? <Text style={styles.raw}>{item.raw}</Text> : null}
      </View>
    </View>
  );
}

const CheckedIcon = withUnistyles(SquareCheck, (theme: Theme) => ({
  color: theme.colors.foreground,
}));
const UncheckedIcon = withUnistyles(Square, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));

function AccessGrid({ items, editing }: { items: readonly AccessItem[]; editing?: CellEditing }) {
  const [measured, setMeasured] = useState(0);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setMeasured(event.nativeEvent.layout.width),
    [],
  );
  const single = items.length < 2 || (measured > 0 && measured < TWO_COLUMN_MIN_WIDTH);
  return (
    <View style={styles.grid} onLayout={onLayout} testID="access-grid">
      {items.map((item) => (
        <AccessCell
          key={item.raw ?? item.label}
          item={item}
          width={single ? "100%" : "50%"}
          editing={editing}
        />
      ))}
    </View>
  );
}

export function AccessDetails({
  access,
  picker,
  facts,
  editing,
  actions,
}: {
  access?: readonly AccessItem[];
  /** Replaces the plain grid with the grouped permission picker. */
  picker?: ReactNode;
  /** Present while the cells can be ticked and unticked. */
  editing?: CellEditing;
  /** Buttons drawn under the grid. */
  actions?: ReactNode;
  facts: readonly DeviceFact[];
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.block}>
      {picker ? (
        <View style={styles.section}>
          {picker}
          {actions}
        </View>
      ) : access ? (
        <View style={styles.section}>
          <Text style={styles.heading}>{t("deviceList.access")}</Text>
          <AccessGrid items={access} editing={editing} />
          {actions}
        </View>
      ) : null}
      {facts.length ? (
        <View style={styles.section}>
          {facts.map((fact) => (
            <View key={fact.label} style={styles.fact}>
              <Text style={styles.label}>{fact.label}</Text>
              <Text style={styles.factValue}>{fact.value}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: {
    gap: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  section: { gap: theme.spacing[2] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: theme.spacing[3] },
  cell: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    paddingRight: theme.spacing[2],
    minWidth: 0,
  },
  editableCell: { minHeight: 44, alignItems: "center" },
  cellPressed: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
  },
  cellText: { flex: 1, minWidth: 0 },
  raw: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  fact: { flexDirection: "row", justifyContent: "space-between", gap: theme.spacing[4] },
  label: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  value: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  factValue: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
    textAlign: "right",
  },
}));
