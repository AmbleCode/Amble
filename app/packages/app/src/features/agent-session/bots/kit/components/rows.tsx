import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Children, Fragment, isValidElement, useMemo, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { settingsStyles } from "@/styles/settings";
import { botsColor } from "../tokens";
import { Icon, type KitIcon } from "./icon";
import { PressRow } from "./press-row";
import { Text } from "./text";
import { translateNow } from "../strings";

/**
 * One card of rows with hairline dividers: settings, a Bot's parts, a list of routines. The card is
 * the settings card shape (`settingsStyles.card`) with no shadow.
 */
export function Rows({
  children,
  iconless,
  style,
  testID,
}: {
  children: ReactNode;
  /** Rows with no glyph tile: the dividers start at the text instead of after the tile. */
  iconless?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[settingsStyles.card, style]} testID={testID}>
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 ? (
            <View style={[styles.divider, iconless ? styles.dividerText : styles.dividerTile]} />
          ) : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

/**
 * A row: a glyph on a quiet tile, a title, a line under it, and what it opens. Pressable when it
 * opens something, with a chevron unless it brings its own control; a row that acts in place has
 * `chevron={false}`.
 */
export function Row({
  icon,
  leading,
  title,
  description,
  alert,
  trailing,
  onPress,
  tone = "default",
  chevron = true,
  disabled,
  accessibilityLabel,
  testID,
}: {
  icon?: KitIcon;
  /** What leads the row when it isn't a glyph: an app's own mark, a Bot's face. */
  leading?: ReactNode;
  title: string;
  description?: string;
  /** A line under the description in the failure color: "Last run failed". */
  alert?: string;
  trailing?: ReactNode;
  onPress?: () => void;
  tone?: "default" | "danger";
  chevron?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const danger = tone === "danger";
  const pressState = useMemo(() => ({ disabled: Boolean(disabled) }), [disabled]);
  let lead: ReactNode = null;
  if (leading) lead = <View style={styles.lead}>{leading}</View>;
  else if (icon) {
    lead = (
      <View style={[styles.lead, styles.tile]}>
        <Icon icon={icon} size={16} color={danger ? "destructive" : "muted-foreground"} />
      </View>
    );
  }
  const content = (
    <View style={[settingsStyles.row, styles.row]}>
      {lead}
      <View style={styles.text}>
        <Text variant="body" tone={danger ? "danger" : "default"} numberOfLines={2}>
          {title}
        </Text>
        {description ? (
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {description}
          </Text>
        ) : null}
        {alert ? (
          <Text variant="caption" tone="danger" numberOfLines={2}>
            {alert}
          </Text>
        ) : null}
      </View>
      {trailing ??
        (onPress && chevron ? (
          <Icon icon={ChevronRight} size={14} color="muted-foreground" />
        ) : null)}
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

/** Where a row's words start when it leads with a tile: the tile and the gap after it. */
const TILE = 32;

const styles = StyleSheet.create((theme) => ({
  row: { gap: theme.spacing[3], justifyContent: "flex-start" },
  lead: { width: TILE, height: TILE, alignItems: "center", justifyContent: "center" },
  tile: {
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: botsColor(theme, "border"),
    backgroundColor: botsColor(theme, "background"),
  },
  text: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  divider: { height: 1, backgroundColor: botsColor(theme, "border") },
  dividerText: { marginLeft: theme.spacing[4] },
  dividerTile: { marginLeft: theme.spacing[4] + TILE + theme.spacing[3] },
}));
