import { memo, useCallback, useEffect, useMemo, useState, type ReactNode, type Ref } from "react";
import {
  AccessibilityInfo,
  Text,
  View,
  type PressableStateCallbackType,
  type ViewStyle,
} from "react-native";
import { withUnistyles } from "react-native-unistyles";
import type { LucideIcon } from "lucide-react-native";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { PressHighlight } from "@/components/ui/press-highlight";
import { isWeb } from "@/constants/platform";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { styles } from "./styles";

/** A theme-aware lucide glyph. Glyphs are decorative; the words next to them carry meaning. */
function GlyphBase({
  icon: Icon,
  size,
  color,
}: {
  icon: LucideIcon;
  size: number;
  color?: string;
}) {
  return <Icon size={size} color={color} />;
}
const ThemedGlyph = withUnistyles(GlyphBase);

export type GlyphTone = "foreground" | "muted" | "danger" | "success" | "warning";
const TONES: Record<GlyphTone, (theme: Theme) => { color: string }> = {
  foreground: (theme) => ({ color: theme.colors.foreground }),
  muted: (theme) => ({ color: theme.colors.foregroundMuted }),
  danger: (theme) => ({ color: theme.colors.statusDanger }),
  success: (theme) => ({ color: theme.colors.statusSuccess }),
  warning: (theme) => ({ color: theme.colors.statusWarning }),
};

export function Glyph({
  icon,
  tone = "muted",
  size = ICON_SIZE.sm,
}: {
  icon: LucideIcon;
  tone?: GlyphTone;
  size?: number;
}) {
  return (
    <View style={styles.glyphFrame}>
      <ThemedGlyph icon={icon} size={size} uniProps={TONES[tone]} />
    </View>
  );
}

/**
 * The system reduce-motion setting, live. Reanimated's own hook reads it once at startup, so a
 * user who turns the setting on mid-session would still see a spinner.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => live && setReduced(value));
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

/** Focus ring only for keyboard focus on the web, like the shared Button. */
export function useRowState() {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const hoverIn = useCallback(() => setHovered(true), []);
  const hoverOut = useCallback(() => setHovered(false), []);
  const focus = useCallback((event: { target: unknown }) => {
    setFocused(
      !isWeb ||
        (event.target as { matches?: (selector: string) => boolean }).matches?.(
          ":focus-visible",
        ) === true,
    );
  }, []);
  const blur = useCallback(() => setFocused(false), []);
  return { hovered, focused, hoverIn, hoverOut, focus, blur };
}

export interface PanelRowProps {
  onPress: () => void;
  accessibilityLabel: string;
  compact: boolean;
  disabled?: boolean;
  /** Overrides the default row layout while keeping hover, focus and the hit area. */
  children: ReactNode;
  testID?: string;
  expanded?: boolean;
  selected?: boolean;
  frame?: "row" | "footer" | "section" | "selector" | "choice";
  /** Hairline above the row, for every row after the first in a card. */
  divider?: boolean;
  rowRef?: Ref<View>;
}

/** One pressable row: hover fill, keyboard focus ring, disabled by opacity only. */
export const PanelRow = memo(function PanelRow({
  onPress,
  accessibilityLabel,
  compact,
  disabled = false,
  children,
  testID,
  expanded,
  selected,
  frame = "row",
  divider = false,
  rowRef,
}: PanelRowProps) {
  const state = useRowState();
  let base: ViewStyle = styles.row;
  if (frame === "footer") base = styles.footerRow;
  else if (frame === "section") base = styles.sectionHeader;
  else if (frame === "selector") base = styles.selectorRow;
  else if (frame === "choice") base = styles.choiceRow;
  const style = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      base,
      compact && styles.rowCompact,
      divider && styles.divider,
      !disabled && (state.hovered || pressed) && styles.rowHover,
      state.focused && styles.rowFocus,
      disabled && styles.rowDisabled,
    ],
    [base, compact, divider, disabled, state.hovered, state.focused],
  );
  const accessibilityState = useMemo(
    () => ({ disabled, expanded, selected }),
    [disabled, expanded, selected],
  );
  return (
    <PressHighlight
      ref={rowRef}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      aria-expanded={expanded}
      aria-selected={selected}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={state.hoverIn}
      onHoverOut={state.hoverOut}
      onFocus={state.focus}
      onBlur={state.blur}
      style={style}
      testID={testID}
    >
      {children}
    </PressHighlight>
  );
});

/** Label, value, chevron: the shared drill-in row. */
export function ValueRow({
  label,
  value,
  onPress,
  compact,
  divider,
  testID,
}: {
  label: string;
  value: string;
  onPress: () => void;
  compact: boolean;
  divider?: boolean;
  testID?: string;
}) {
  return (
    <PanelRow
      onPress={onPress}
      accessibilityLabel={`${label}: ${value}`}
      compact={compact}
      divider={divider}
      testID={testID}
    >
      <Text style={styles.rowLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.rowValue} numberOfLines={1} ellipsizeMode="tail">
        {value}
      </Text>
      <Glyph icon={ChevronRight} />
    </PanelRow>
  );
}

/** A read-only label and value, aligned on the same rails as `ValueRow`. */
export function StaticRow({
  label,
  value,
  compact,
  divider,
  testID,
}: {
  label: string;
  value: string;
  compact: boolean;
  divider?: boolean;
  testID?: string;
}) {
  return (
    <View
      style={[styles.row, compact && styles.rowCompact, divider && styles.divider]}
      accessible
      accessibilityLabel={`${label}: ${value}`}
      testID={testID}
    >
      <Text style={styles.rowLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.rowValue} numberOfLines={1} ellipsizeMode="tail">
        {value}
      </Text>
    </View>
  );
}
