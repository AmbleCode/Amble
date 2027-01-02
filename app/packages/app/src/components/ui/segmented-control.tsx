// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, type ReactNode } from "react";
import {
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
  type PressableStateCallbackType,
} from "react-native";
import type { StyleProp, TextStyle, ViewStyle } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  createControlGeometry,
  controlIconSize,
  segmentHeightForLayout,
  TOUCH_TARGET,
  type ControlSize,
} from "@/components/ui/control-geometry";
import { useContainedControlSize } from "@/components/ui/control-size";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";

type SegmentedControlIconRenderer = (props: { color: string; size: number }) => ReactNode;

export interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
  icon?: SegmentedControlIconRenderer;
  disabled?: boolean;
  testID?: string;
  /** Shown below the segment while the pointer is over it. */
  tooltip?: string;
}

export type SegmentedControlVariant = "track" | "pills" | "grouped";
export type SegmentedControlFill = boolean | "content";

interface SegmentedControlProps<T extends string> {
  options: SegmentedControlOption<T>[];
  value: T | null;
  onValueChange: (value: T) => void;
  size?: ControlSize;
  /** `grouped` is Amble's padded tray with equal-width segments. Defaults to `track`. */
  variant?: SegmentedControlVariant;
  /** Let segments flow onto further lines instead of overflowing. */
  wrap?: boolean;
  hideLabels?: boolean;
  /**
   * Fill the container's width, for a control that heads a surface. `true` gives every segment an
   * equal share. `"content"` shares only the room the labels leave, so a long label beside short
   * ones stays whole on a narrow phone.
   */
  fill?: SegmentedControlFill;
  /**
   * Each segment takes presses across a full touch-target line centred on it, for a strip that
   * stands alone on a touch screen. The segments still draw at their size.
   */
  touchLine?: boolean;
  onOptionLayout?: (value: T, event: LayoutChangeEvent) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface SegmentIconProps {
  icon: SegmentedControlIconRenderer;
  iconSize: number;
  iconColor: string;
}

function SegmentIcon({ icon, iconSize, iconColor }: SegmentIconProps) {
  return <View style={styles.iconContainer}>{icon({ color: iconColor, size: iconSize })}</View>;
}

const ThemedSegmentIcon = withUnistyles(SegmentIcon);

const selectedIconMapping = (theme: Theme) => ({ iconColor: theme.colors.foreground });
const mutedIconMapping = (theme: Theme) => ({ iconColor: theme.colors.foregroundMuted });

export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  size: sizeProp,
  variant = "track",
  hideLabels = false,
  fill = false,
  wrap = false,
  touchLine = false,
  onOptionLayout,
  style,
  testID,
}: SegmentedControlProps<T>) {
  const containedSize = useContainedControlSize();
  const isCompact = useIsCompactFormFactor();
  const size = sizeProp ?? containedSize ?? "md";
  const hitSlop = useMemo(() => {
    if (!touchLine) return undefined;
    const reach = Math.max(0, (TOUCH_TARGET - segmentHeightForLayout(size, isCompact)) / 2);
    return { top: reach, bottom: reach };
  }, [isCompact, size, touchLine]);
  const sizeStyles = {
    sm: {
      container: variant === "pills" ? styles.containerPillsSm : styles.containerSm,
      segment: styles.segmentSm,
      label: styles.labelSm,
    },
    md: {
      container: variant === "pills" ? styles.containerPillsMd : styles.containerMd,
      segment: styles.segmentMd,
      label: styles.labelMd,
    },
  }[size];
  const containerVariantStyle = variant === "pills" ? styles.containerPills : styles.containerTrack;
  const containerSizeStyle = sizeStyles.container;
  const segmentSizeStyle = sizeStyles.segment;
  const labelSizeStyle = sizeStyles.label;
  const iconSize = controlIconSize[size];
  const grouped = variant === "grouped";
  const groupedSizeStyle = grouped && size === "md" ? styles.groupedSegmentMd : undefined;

  // A visible track stops at its last segment. `fill` and a caller's own `style` own the width.
  const hugs = variant !== "pills" && !fill && style === undefined;

  const containerStyle = useMemo(
    () => [
      styles.container,
      containerVariantStyle,
      containerSizeStyle,
      grouped && styles.groupedContainer,
      wrap && styles.containerWrap,
      touchLine && styles.containerTouchLine,
      hugs && styles.containerHugging,
      style,
    ],
    [containerSizeStyle, containerVariantStyle, grouped, hugs, style, touchLine, wrap],
  );

  const control = (
    <View style={containerStyle} testID={testID}>
      {options.map((option) => {
        const isSelected = option.value === value;

        return (
          <SegmentItem
            key={option.value}
            option={option}
            isSelected={isSelected}
            variant={variant}
            grouped={grouped}
            groupedSizeStyle={groupedSizeStyle}
            iconSize={iconSize}
            hideLabels={hideLabels}
            fill={fill}
            hitSlop={hitSlop}
            segmentSizeStyle={segmentSizeStyle}
            labelSizeStyle={labelSizeStyle}
            currentValue={value}
            onValueChange={onValueChange}
            onOptionLayout={onOptionLayout}
          />
        );
      })}
    </View>
  );
  // A row around the track, not `alignSelf`: that would move a control that sits in a row.
  return hugs ? <View style={styles.hugRow}>{control}</View> : control;
}

function SegmentItem<T extends string>({
  option,
  isSelected,
  variant,
  grouped,
  groupedSizeStyle,
  iconSize,
  hideLabels,
  fill,
  hitSlop,
  segmentSizeStyle,
  labelSizeStyle,
  currentValue,
  onValueChange,
  onOptionLayout,
}: {
  option: SegmentedControlOption<T>;
  isSelected: boolean;
  variant: SegmentedControlVariant;
  grouped: boolean;
  groupedSizeStyle: StyleProp<ViewStyle>;
  iconSize: number;
  hideLabels: boolean;
  fill: SegmentedControlFill;
  hitSlop?: { top: number; bottom: number };
  segmentSizeStyle: StyleProp<ViewStyle>;
  labelSizeStyle: StyleProp<TextStyle>;
  currentValue: T | null;
  onValueChange: (value: T) => void;
  onOptionLayout?: (value: T, event: LayoutChangeEvent) => void;
}) {
  const labelStyle = useMemo(
    () => [
      styles.label,
      labelSizeStyle,
      isSelected && styles.labelSelected,
      grouped && isSelected && styles.groupedLabelSelected,
    ],
    [labelSizeStyle, isSelected, grouped],
  );
  const handlePress = useCallback(() => {
    if (!option.disabled && option.value !== currentValue) {
      onValueChange(option.value);
    }
  }, [option.disabled, option.value, currentValue, onValueChange]);
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      onOptionLayout?.(option.value, event);
    },
    [onOptionLayout, option.value],
  );
  const selectedStyle = variant === "pills" ? styles.segmentPillSelected : styles.segmentSelected;
  const pressableStyle = useCallback(
    ({
      hovered,
      pressed,
      focused,
    }: PressableStateCallbackType & { hovered?: boolean; focused?: boolean }) => [
      styles.segment,
      segmentSizeStyle,
      grouped && styles.groupedSegment,
      groupedSizeStyle,
      fill === true && styles.segmentFill,
      fill === "content" && styles.segmentFillContent,
      isSelected && selectedStyle,
      Boolean(hovered) && !isSelected && styles.segmentHover,
      grouped && Boolean(hovered) && !isSelected && styles.groupedSegmentHover,
      pressed && !isSelected && styles.segmentPressed,
      grouped && Boolean(focused) && styles.groupedSegmentFocused,
      option.disabled && styles.segmentDisabled,
    ],
    [fill, isSelected, option.disabled, segmentSizeStyle, selectedStyle, grouped, groupedSizeStyle],
  );
  const accessibilityState = useMemo(
    () => ({ selected: isSelected, disabled: option.disabled }),
    [isSelected, option.disabled],
  );
  const segment = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={option.label}
      accessibilityHint={option.tooltip}
      accessibilityState={accessibilityState}
      aria-selected={isSelected}
      disabled={option.disabled}
      testID={option.testID}
      hitSlop={hitSlop}
      onPress={handlePress}
      onLayout={onOptionLayout ? handleLayout : undefined}
      style={pressableStyle}
    >
      {option.icon ? (
        <ThemedSegmentIcon
          icon={option.icon}
          iconSize={iconSize}
          uniProps={isSelected ? selectedIconMapping : mutedIconMapping}
        />
      ) : null}
      {hideLabels ? null : (
        <Text style={labelStyle} numberOfLines={1}>
          {option.label}
        </Text>
      )}
    </Pressable>
  );
  if (!option.tooltip) return segment;
  return (
    <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>{segment}</TooltipTrigger>
      <TooltipContent side="bottom" offset={8}>
        <Text style={styles.tooltipText}>{option.tooltip}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => {
  const geometry = createControlGeometry(theme);

  return {
    container: {
      flexDirection: "row",
      alignItems: "center",
    },
    hugRow: {
      flexDirection: "row",
    },
    // Lets a long or wrapping control still give way to a narrow parent.
    containerHugging: {
      flexShrink: 1,
    },
    containerTrack: {
      backgroundColor: theme.colors.surface2,
    },
    containerPills: {
      backgroundColor: "transparent",
    },
    containerSm: {
      ...geometry.segmentedContainerSm,
    },
    containerMd: {
      ...geometry.segmentedContainerMd,
    },
    containerWrap: {
      flexWrap: "wrap",
    },
    groupedContainer: {
      ...geometry.groupedSegmentedContainer,
      backgroundColor: theme.colors.surface2,
    },
    containerPillsSm: {
      ...geometry.segmentedPillsContainerSm,
    },
    containerPillsMd: {
      ...geometry.segmentedPillsContainerMd,
    },
    // Room for the segments' press lines, which reach past them inside the strip.
    containerTouchLine: {
      minHeight: TOUCH_TARGET,
    },
    segment: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
      gap: theme.spacing[1],
      borderWidth: theme.borderWidth[1],
      borderColor: "transparent",
    },
    segmentSm: {
      ...geometry.segmentedSegmentSm,
    },
    segmentMd: {
      ...geometry.segmentedSegmentMd,
    },
    groupedSegment: {
      ...geometry.groupedSegmentedSegment,
    },
    groupedSegmentMd: {
      ...geometry.groupedSegmentedSegmentMd,
    },
    groupedSegmentHover: {
      backgroundColor: theme.colors.interactionHighlight,
    },
    groupedSegmentFocused: {
      ...geometry.controlActive,
    },
    segmentFill: {
      flexGrow: 1,
      flexBasis: 0,
      flexShrink: 1,
      minWidth: 0,
    },
    segmentFillContent: {
      flexGrow: 1,
      flexBasis: "auto",
      flexShrink: 1,
      minWidth: 0,
      // The least room beside a label; growing the segments adds the rest.
      paddingHorizontal: theme.spacing[2],
    },
    segmentSelected: {
      backgroundColor: theme.colors.surfaceSegmentThumb,
      borderColor: theme.colors.borderSegmentThumb,
      shadowColor: theme.shadow.sm.shadowColor,
      shadowOffset: { width: 0, height: 1 },
      shadowRadius: 2,
      shadowOpacity: 1,
      elevation: 1,
    },
    segmentPillSelected: {
      backgroundColor: theme.colors.surface3,
    },
    segmentHover: {
      backgroundColor: theme.colors.interactionHighlight,
    },
    segmentPressed: {
      backgroundColor: theme.colors.surface3,
    },
    segmentDisabled: {
      opacity: theme.opacity[50],
    },
    iconContainer: {
      alignItems: "center",
      justifyContent: "center",
    },
    label: {
      color: theme.colors.foregroundMuted,
      fontWeight: theme.fontWeight.normal,
    },
    groupedLabelSelected: {
      fontWeight: theme.fontWeight.semibold,
    },
    labelSm: {
      ...geometry.segmentedLabelSm,
    },
    labelMd: {
      ...geometry.segmentedLabelMd,
    },
    labelSelected: {
      color: theme.colors.foreground,
    },
    tooltipText: {
      fontSize: theme.fontSize.base,
      color: theme.colors.popoverForeground,
    },
  };
});
