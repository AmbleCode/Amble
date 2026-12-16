import { Check, Minus } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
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

function AccessCell({ item, width }: { item: AccessItem; width: "50%" | "100%" }) {
  const { t } = useTranslation();
  const style = useMemo(() => [styles.cell, { width }], [width]);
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
        {item.raw ? <Text style={styles.raw}>{item.raw}</Text> : null}
      </View>
    </View>
  );
}

function AccessGrid({ items }: { items: readonly AccessItem[] }) {
  const [measured, setMeasured] = useState(0);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setMeasured(event.nativeEvent.layout.width),
    [],
  );
  const single = items.length < 2 || (measured > 0 && measured < TWO_COLUMN_MIN_WIDTH);
  return (
    <View style={styles.grid} onLayout={onLayout} testID="access-grid">
      {items.map((item) => (
        <AccessCell key={item.raw ?? item.label} item={item} width={single ? "100%" : "50%"} />
      ))}
    </View>
  );
}

export function AccessDetails({
  access,
  facts,
}: {
  access?: readonly AccessItem[];
  facts: readonly DeviceFact[];
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.block}>
      {access ? (
        <View style={styles.section}>
          <Text style={styles.heading}>{t("deviceList.access")}</Text>
          <AccessGrid items={access} />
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
  cellText: { flex: 1, minWidth: 0 },
  raw: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.xs },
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
