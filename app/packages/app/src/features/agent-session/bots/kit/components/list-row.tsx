import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../tokens";
import { Icon, type KitIcon } from "./icon";
import { PressRow } from "./press-row";
import { Text } from "./text";
import { translateNow } from "../strings";

/** How wide what leads a row is, so every row's words start on the same line. */
const LEAD = 40;

/**
 * A row of a top-level list, edge to edge with no card around it: what leads it, its name, a line
 * under it and what trails it. A page of settings, with its card and hairlines, is `Rows`.
 */
export function ListRow({
  leading,
  title,
  description,
  trailing,
  onPress,
  chevron = false,
  disabled,
  accessibilityLabel,
  accessibilityState,
  testID,
}: {
  leading?: ReactNode;
  title: string;
  description?: string;
  trailing?: ReactNode;
  onPress?: () => void;
  /** True for a row that opens a page. */
  chevron?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; busy?: boolean };
  testID?: string;
}) {
  const pressState = useMemo(
    () => ({ ...accessibilityState, disabled: Boolean(disabled) }),
    [accessibilityState, disabled],
  );
  const content = (
    <View style={styles.listRow}>
      {leading}
      <View style={styles.text}>
        <Text variant="label" numberOfLines={2}>
          {title}
        </Text>
        {description ? (
          <Text tone="muted" numberOfLines={3}>
            {description}
          </Text>
        ) : null}
      </View>
      {trailing ??
        (chevron ? <Icon icon={ChevronRight} size={14} color="muted-foreground" /> : null)}
    </View>
  );
  if (!onPress) return testID ? <View testID={testID}>{content}</View> : content;
  return (
    <PressRow
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? translateNow(title)}
      accessibilityState={pressState}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
    >
      {content}
    </PressRow>
  );
}

/**
 * A row of a settings list, edge to edge and shorter than `ListRow`: the part's glyph, its name,
 * what it is set to now under it, and a chevron. A row that acts in place has no chevron; one that
 * can't be taken back is in the failure color.
 */
export function SettingRow({
  icon,
  title,
  value,
  onPress,
  tone = "default",
  chevron = true,
  disabled,
  accessibilityLabel,
  testID,
}: {
  icon: KitIcon;
  title: string;
  /** What the part is set to now, small and quiet under its name. */
  value?: string;
  onPress: () => void;
  tone?: "default" | "danger";
  chevron?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const danger = tone === "danger";
  const pressState = useMemo(() => ({ disabled: Boolean(disabled) }), [disabled]);
  return (
    <PressRow
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ??
        (value ? `${translateNow(title)}, ${translateNow(value)}` : translateNow(title))
      }
      accessibilityState={pressState}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
    >
      <View style={styles.settingRow}>
        <Icon icon={icon} size={16} color={danger ? "destructive" : "foreground"} />
        <View style={styles.text}>
          <Text tone={danger ? "danger" : "default"} numberOfLines={1}>
            {title}
          </Text>
          {value ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {value}
            </Text>
          ) : null}
        </View>
        {chevron ? <Icon icon={ChevronRight} size={14} color="muted-foreground" /> : null}
      </View>
    </PressRow>
  );
}

/** The name over a group of rows on a top-level list, on the line the rows' words start on. */
export function ListHeading({ children }: { children: string }) {
  return (
    <Text variant="caption" tone="muted" accessibilityRole="header" style={styles.heading}>
      {children}
    </Text>
  );
}

/** A thing's first letter on a quiet rounded square, for a row about a place, not a person. */
export function Monogram({ name, size = LEAD }: { name: string; size?: number }) {
  const letter = name.trim()[0]?.toUpperCase() ?? "?";
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.monogram, { width: size, height: size }]}
    >
      <Text variant="label">{letter}</Text>
    </View>
  );
}

/** What leads a row about a thing: its glyph on the quiet fill, round. */
export function RowGlyph({
  icon,
  tone = "default",
  size = LEAD,
}: {
  icon: KitIcon;
  tone?: "default" | "danger";
  size?: number;
}) {
  return (
    <View style={[styles.glyph, { width: size, height: size }]}>
      <Icon icon={icon} size={16} color={tone === "danger" ? "destructive" : "foreground"} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  listRow: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  settingRow: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[4],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
  },
  text: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  heading: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[7],
    paddingBottom: theme.spacing[1],
    fontWeight: theme.fontWeight.medium,
  },
  monogram: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    backgroundColor: botsColor(theme, "muted"),
  },
  glyph: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    backgroundColor: botsColor(theme, "muted"),
  },
}));
