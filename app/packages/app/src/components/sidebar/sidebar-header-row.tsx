// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  sidebarMetrics,
  SIDEBAR_ITEM_HIT_SLOP,
  SIDEBAR_ONE_LINE_ROW_HEIGHT,
} from "@/components/sidebar/sidebar-metrics";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
  type Ref,
} from "react";
import { Platform, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  HEADER_INNER_HEIGHT,
  HEADER_INNER_HEIGHT_MOBILE,
  useIsCompactFormFactor,
} from "@/constants/layout";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Shortcut } from "@/components/ui/shortcut";

import { densityIconBox, type DensityIconSizes } from "@/styles/density";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import type { ShortcutKey } from "@/utils/format-shortcut";

/**
 * True where the sidebar is drawn as an icon-only rail: compact rows then show only their glyph
 * and the label, count and shortcut move into the tooltip.
 */
export const SidebarRailContext = createContext(false);

type SidebarHeaderRowVariant = "header" | "compact" | "inline";

export type SidebarRowIcon = ComponentType<{ size: number; color: string; strokeWidth?: number }>;

interface SidebarHeaderRowProps {
  icon: SidebarRowIcon | null;
  label: string;
  onPress: () => void;
  isActive?: boolean;
  testID?: string;
  nativeID?: string;
  accessibilityLabel?: string;
  /** Explains the action on hover and focus; the accessible name stays the short label. */
  tooltip?: string;
  /**
   * "header" (default): a sidebar-height row with its own bottom separator —
   * the lone header at the top of a sidebar (settings "Back to workspace").
   * "compact": a row with no separator, for entries that
   * sit in a header group whose wrapper owns the single divider.
   * "inline": a full-width row with no inset, for a row inside a padded container such as the
   * sidebar footer.
   */
  variant?: SidebarHeaderRowVariant;
  /** Shown in the right slot while the row is hovered, when `trailing` is not set. */
  shortcutKeys?: ShortcutKey[][] | null;
  /** Count at the trailing edge, in an accent pill, and in the accessible name. 0 hides it. */
  badge?: number;
  /**
   * A quiet trailing count in the badge's slot but without its fill: "how much is here" (saved
   * apps), never "needs you now". A row sets one of `badge` and `trailingCount`.
   */
  trailingCount?: number;
  /**
   * The right slot. A sibling of the row's button, never inside it (web cannot nest buttons). A
   * press on the slot presses the row; a button inside it presses on its own.
   */
  trailing?: ReactNode;
  rowRef?: Ref<View>;
  /** A finger gets a 44pt target on this row, as on the rail. */
  touchTarget?: boolean;
}

export function SidebarHeaderRow({
  icon,
  label,
  onPress,
  isActive = false,
  testID,
  nativeID,
  accessibilityLabel,
  tooltip,
  variant = "header",
  shortcutKeys = null,
  badge = 0,
  trailingCount = 0,
  trailing,
  rowRef,
  touchTarget = false,
}: SidebarHeaderRowProps) {
  const isCompact = useIsCompactFormFactor();
  const rail = useContext(SidebarRailContext) && variant === "compact";
  // A finger gets a 44pt target on the rail.
  const { touchScreen } = usePointerCapabilities();
  const [isHovered, setIsHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setIsHovered(true), []);
  const handlePointerLeave = useCallback(() => setIsHovered(false), []);
  // The button and its trailing slot are siblings, so the row owns the pressed fill for both.
  const [isPressed, setIsPressed] = useState(false);
  const handlePressIn = useCallback(() => setIsPressed(true), []);
  const handlePressOut = useCallback(() => setIsPressed(false), []);
  const [focused, setFocused] = useState(false);
  const handleFocus = useCallback(() => {
    setFocused(Platform.OS !== "web" || Boolean(document.activeElement?.matches(":focus-visible")));
  }, []);
  const handleBlur = useCallback(() => setFocused(false), []);
  const isHighlighted = isHovered || isActive;
  const iconSize = ROW_ICON_SIZES[variant];
  const count = badge > 0 ? badge : trailingCount;
  const nameWithCount = count > 0 ? `${label}. ${count}` : label;

  let right = trailing ?? null;
  if (right === null && shortcutKeys && isHovered && !rail) {
    right = <Shortcut chord={shortcutKeys} />;
  }

  const railButtonStyle = useMemo(
    () => [styles.buttonRail, touchScreen && styles.railTouch],
    [touchScreen],
  );
  const buttonStyle = useMemo(
    () => [
      styles.button,
      variant === "compact" && styles.buttonCompact,
      touchTarget && touchScreen && styles.rowTouch,
    ],
    [variant, touchTarget, touchScreen],
  );
  const rowStyle = useMemo(
    () => [
      styles.row,
      variant === "compact" && styles.rowCompact,
      isHovered && styles.rowHovered,
      isActive && styles.rowActive,
      isPressed && styles.rowPressed,
      rail && styles.rowRail,
      rail && touchScreen && styles.railTouch,
      touchTarget && touchScreen && styles.rowTouch,
      focused && styles.rowFocused,
    ],
    [variant, isHovered, isActive, isPressed, rail, touchTarget, touchScreen, focused],
  );

  const button = (
    <PressHighlight
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hitSlop={SIDEBAR_ITEM_HIT_SLOP}
      testID={testID}
      nativeID={nativeID}
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? nameWithCount}
      accessibilityHint={tooltip}
      accessibilityState={isActive ? SELECTED_STATE : undefined}
      aria-selected={isActive}
      aria-current={isActive ? "page" : undefined}
      style={rail ? railButtonStyle : buttonStyle}
    >
      {icon ? (
        <DensityIcon
          icon={icon}
          size={iconSize}
          strokeWidth={1.75}
          color={isHighlighted ? "foreground" : "foregroundMuted"}
        />
      ) : (
        <View style={styles.iconSpacer(iconSize)} />
      )}
      {rail ? null : (
        <Text numberOfLines={1} style={[styles.label, isHighlighted && styles.labelHighlighted]}>
          {label}
        </Text>
      )}
      {badge > 0 ? (
        <View
          style={[styles.badge, rail && styles.badgeRail]}
          testID={testID ? `${testID}-badge` : undefined}
        >
          {rail ? null : <Text style={styles.badgeText}>{badge}</Text>}
        </View>
      ) : null}
      {badge === 0 && trailingCount > 0 && !rail ? (
        <Text style={styles.trailingCount} testID={testID ? `${testID}-count` : undefined}>
          {trailingCount}
        </Text>
      ) : null}
    </PressHighlight>
  );

  const describedButton =
    rail || tooltip ? (
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right" offset={8} testID={testID ? `${testID}-tooltip` : undefined}>
          <View>
            {rail ? <Text style={styles.tooltipText}>{nameWithCount}</Text> : null}
            {tooltip ? <Text style={styles.tooltipText}>{tooltip}</Text> : null}
          </View>
        </TooltipContent>
      </Tooltip>
    ) : (
      button
    );

  return (
    <View
      ref={rowRef}
      collapsable={false}
      style={[getContainerStyle(variant, isCompact), rail && styles.containerRail]}
    >
      <View
        style={rowStyle}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
      >
        {describedButton}
        {right === null || rail ? null : (
          <PressHighlight
            onPress={onPress}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            accessible={false}
            focusable={false}
            style={styles.trailing}
          >
            {right}
          </PressHighlight>
        )}
      </View>
    </View>
  );
}

/**
 * A sidebar row's icon and label, muted until the row is highlighted. A row with its own button
 * lays them out in a row with a `theme.spacing[2]` gap.
 */
export function SidebarRowLabel({
  icon,
  label,
  iconSize = "sm",
  isHighlighted,
}: {
  icon: SidebarRowIcon | null;
  label: string;
  iconSize?: DensityIconSizes;
  isHighlighted: boolean;
}) {
  return (
    <>
      {icon ? (
        <DensityIcon
          icon={icon}
          size={iconSize}
          color={isHighlighted ? "foreground" : "foregroundMuted"}
        />
      ) : (
        <View style={styles.iconSpacer(iconSize)} />
      )}
      <Text style={[styles.label, isHighlighted && styles.labelHighlighted]}>{label}</Text>
    </>
  );
}

const SELECTED_STATE = { selected: true } as const;

/**
 * Touch-sized, every row's icon is `md`, so it fills the avatar rail and the label starts on the
 * titles' rail. Compact header rows also keep `md` (`16pt`) on pointer so plugin labels land on the
 * same title rail (`x=40`) as workspace rows.
 */
const ROW_ICON_SIZES: Record<SidebarHeaderRowVariant, DensityIconSizes> = {
  header: "md",
  compact: "md",
  inline: { touch: "md", pointer: "sm" },
};

const styles = StyleSheet.create((theme) => {
  const metrics = sidebarMetrics(theme.fontSize.base);
  return {
    container: {
      paddingHorizontal: theme.spacing[2],
      justifyContent: "center",
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      userSelect: "none",
    },
    containerHeightCompact: {
      height: HEADER_INNER_HEIGHT_MOBILE,
    },
    containerHeightWide: {
      height: HEADER_INNER_HEIGHT,
    },
    containerCompact: {
      paddingHorizontal: theme.spacing[2],
      justifyContent: "center",
      userSelect: "none",
    },
    containerInline: {
      width: "100%",
      justifyContent: "center",
      userSelect: "none",
    },
    containerRail: { alignItems: "center" },
    row: {
      flexDirection: "row",
      alignItems: "center",
      // A sidebar list's one-line row. Shorter than the header strip, so the hover highlight clears
      // the strip's bottom separator.
      minHeight: SIDEBAR_ONE_LINE_ROW_HEIGHT,
      borderRadius: theme.borderRadius.lg,
    },
    rowCompact: { borderRadius: theme.borderRadius.lg, minHeight: metrics.compactHeight },
    // Hover is the quiet sidebar fill; the current destination takes the stronger highlight.
    rowHovered: {
      backgroundColor: theme.colors.surfaceSidebarHover,
    },
    rowActive: {
      backgroundColor: theme.colors.interactionHighlight,
    },
    // The workspace rows' pressed fill.
    rowPressed: {
      backgroundColor: theme.colors.surfaceSidebarSelected,
    },
    rowRail: { width: 40, minHeight: 40, justifyContent: "center" },
    railTouch: { width: 44, minHeight: 44 },
    rowTouch: { minHeight: 44 },
    rowFocused: {
      outlineColor: theme.colors.accentBright,
      outlineWidth: 2,
      outlineStyle: "solid",
      outlineOffset: -2,
    },
    button: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[2],
      minHeight: SIDEBAR_ONE_LINE_ROW_HEIGHT,
      paddingVertical: theme.spacing[1],
      // Match the project rows' inner padding so the icons align on one vertical
      // edge with the list below.
      paddingHorizontal: theme.spacing[2],
    },
    buttonCompact: {
      minHeight: metrics.compactHeight,
      paddingVertical: metrics.compactPadding,
    },
    buttonRail: {
      width: 40,
      minHeight: 40,
      alignItems: "center",
      justifyContent: "center",
    },
    iconSpacer: (size: DensityIconSizes) => ({
      width: densityIconBox(size),
      height: densityIconBox(size),
    }),
    label: {
      flexShrink: 1,
      fontSize: theme.fontSize.base,
      fontWeight: theme.fontWeight.normal,
      color: theme.colors.foregroundMuted,
    },
    labelHighlighted: {
      color: theme.colors.foreground,
    },
    trailing: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[1],
      paddingRight: theme.spacing[2],
    },
    tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.base },
    // Attention: the accent fill says "this needs you".
    badge: {
      marginLeft: "auto",
      minWidth: 20,
      height: 20,
      paddingHorizontal: theme.spacing[1],
      borderRadius: theme.borderRadius.full,
      backgroundColor: theme.colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeRail: {
      position: "absolute",
      top: 2,
      right: 2,
      minWidth: 10,
      height: 10,
      paddingHorizontal: 0,
    },
    badgeText: {
      color: theme.colors.accentForeground,
      fontSize: theme.fontSize.sm,
      fontWeight: theme.fontWeight.semibold,
    },
    // A saved count is a fact about the destination, not an alert: no fill, no accent.
    trailingCount: {
      marginLeft: "auto",
      color: theme.colors.foregroundMuted,
      fontSize: theme.fontSize.sm,
      fontWeight: theme.fontWeight.normal,
    },
  };
});

function getContainerStyle(variant: SidebarHeaderRowVariant, isCompact: boolean) {
  switch (variant) {
    case "header":
      return [
        styles.container,
        isCompact ? styles.containerHeightCompact : styles.containerHeightWide,
      ];
    case "compact":
      return styles.containerCompact;
    case "inline":
      return styles.containerInline;
  }
}
