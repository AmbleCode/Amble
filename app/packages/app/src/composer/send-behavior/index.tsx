// Modified by Amble; new feature for switching the composer's send behavior in place.
import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Text, View, type PressableProps, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Compass from "lucide-react-native/icons/compass";
import ListPlus from "lucide-react-native/icons/list-plus";
import OctagonX from "lucide-react-native/icons/octagon-x";
import { Button } from "@/components/ui/button";
import { CONTROL_HEIGHTS, createControlGeometry } from "@/components/ui/control-geometry";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import type { SendBehavior } from "@/hooks/use-settings";
import { isWeb } from "@/constants/platform";
import { ICON_SIZE } from "@/styles/theme";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMenuContext } from "@/components/ui/menu";

export { useSendBehaviorToolbarPlacement } from "./use-toolbar-placement";

export interface SendBehaviorOption {
  value: SendBehavior;
  labelKey: string;
  descriptionKey: string;
  testID: string;
}

/**
 * The one definition of the three send behaviors, in the same order Settings
 * lists them. Labels and descriptions are the Settings strings on purpose: a
 * user who learns "steer" in one surface must not meet a second name for it in
 * the other.
 */
export const SEND_BEHAVIOR_OPTIONS: readonly SendBehaviorOption[] = [
  {
    value: "interrupt",
    labelKey: "settings.general.defaultSend.options.interrupt",
    descriptionKey: "settings.general.defaultSend.descriptions.interrupt",
    testID: "send-behavior-interrupt",
  },
  {
    value: "steer",
    labelKey: "settings.general.defaultSend.options.steer",
    descriptionKey: "settings.general.defaultSend.descriptions.steer",
    testID: "send-behavior-steer",
  },
  {
    value: "queue",
    labelKey: "settings.general.defaultSend.options.queue",
    descriptionKey: "settings.general.defaultSend.descriptions.queue",
    testID: "send-behavior-queue",
  },
];

const ThemedInterruptIcon = withUnistyles(OctagonX);
type ThemedBehaviorIcon = typeof ThemedInterruptIcon;

const THEMED_ICONS: Record<SendBehavior, ThemedBehaviorIcon> = {
  interrupt: ThemedInterruptIcon,
  steer: withUnistyles(Compass),
  queue: withUnistyles(ListPlus),
};

const selectedIconMapping = (theme: Theme) => ({ color: theme.colors.accentBright });
const unselectedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function BehaviorIcon({
  behavior,
  size,
  selected = true,
}: {
  behavior: SendBehavior;
  size: number;
  selected?: boolean;
}) {
  const Icon = THEMED_ICONS[behavior];
  return (
    <Icon
      size={size}
      strokeWidth={selected ? 2.5 : 2}
      uniProps={selected ? selectedIconMapping : unselectedIconMapping}
    />
  );
}

export interface SendBehaviorSelectorProps {
  value: SendBehavior;
  onChange: (value: SendBehavior) => void;
  /** Icon size in pixels; defaults to the composer's icon size. */
  iconSize?: number;
  disabled?: boolean;
  testID?: string;
  presentation?: "legacy" | "inline" | "menu";
}

/** Expand the current-behavior button into three inline icons on every layout. */
export function SendBehaviorSelector({
  value,
  onChange,
  iconSize,
  disabled = false,
  testID = "composer-send-behavior",
  presentation = "legacy",
}: SendBehaviorSelectorProps) {
  const isCompact = useIsCompactFormFactor();
  const resolvedIconSize = iconSize ?? (presentation === "legacy" ? ICON_SIZE.lg : ICON_SIZE.md);
  const [expanded, setExpanded] = useState(false);
  const selectBehavior = useCallback(
    (next: SendBehavior) => {
      if (expanded && next !== value) onChange(next);
      setExpanded((open) => !open);
    },
    [expanded, onChange, value],
  );
  if (presentation === "inline")
    return (
      <IconBehaviorOptions
        value={value}
        onChange={onChange}
        disabled={disabled}
        iconSize={resolvedIconSize}
      />
    );
  if (presentation === "menu")
    return (
      <BehaviorMenu
        value={value}
        onChange={onChange}
        disabled={disabled}
        iconSize={resolvedIconSize}
      />
    );
  return (
    <View style={styles.options} testID={testID}>
      {SEND_BEHAVIOR_OPTIONS.filter((option) => expanded || value === option.value).map(
        (option) => (
          <InlineBehaviorOption
            key={option.value}
            option={option}
            selected={value === option.value}
            onSelect={selectBehavior}
            iconSize={resolvedIconSize}
            compact={isCompact}
            disabled={disabled}
            expanded={expanded}
            testID={expanded ? option.testID : `${testID}-overflow`}
          />
        ),
      )}
    </View>
  );
}

function IconBehaviorOptions({
  value,
  onChange,
  disabled,
  iconSize = ICON_SIZE.md,
}: SendBehaviorSelectorProps) {
  const { t } = useTranslation();
  const refs = useRef<Array<View | null>>([]);
  const setRef = useCallback((index: number, node: View | null) => {
    refs.current[index] = node;
  }, []);
  const navigate = useCallback(
    (event: KeyboardEvent, index: number) => {
      if (!isWeb || disabled) return;
      let next: number;
      switch (event.key) {
        case "ArrowDown":
        case "ArrowRight":
          next = (index + 1) % 3;
          break;
        case "ArrowUp":
        case "ArrowLeft":
          next = (index + 2) % 3;
          break;
        case "Home":
          next = 0;
          break;
        case "End":
          next = 2;
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
      onChange(SEND_BEHAVIOR_OPTIONS[next].value);
      (refs.current[next] as unknown as HTMLElement | null)?.focus();
    },
    [disabled, onChange],
  );
  return (
    <View
      style={styles.iconOptions}
      accessibilityRole="radiogroup"
      accessibilityLabel={t("settings.general.defaultSend.label")}
      aria-orientation="horizontal"
      testID="composer-send-behavior-inline"
    >
      {SEND_BEHAVIOR_OPTIONS.map((option, index) => (
        <IconBehaviorOption
          key={option.value}
          option={option}
          iconSize={iconSize}
          index={index}
          selected={option.value === value}
          disabled={disabled ?? false}
          onChange={onChange}
          setRef={setRef}
          navigate={navigate}
        />
      ))}
    </View>
  );
}

function IconBehaviorOption({
  option,
  iconSize,
  menu = false,
  index,
  selected,
  disabled,
  onChange,
  setRef,
  navigate,
}: {
  option: SendBehaviorOption;
  iconSize: number;
  menu?: boolean;
  index: number;
  selected: boolean;
  disabled: boolean;
  onChange: SendBehaviorSelectorProps["onChange"];
  setRef?: (index: number, node: View | null) => void;
  navigate?: (event: KeyboardEvent, index: number) => void;
}) {
  const { t } = useTranslation();
  const ref = useCallback((node: View | null) => setRef?.(index, node), [index, setRef]);
  const state = useMemo(() => ({ checked: selected, disabled }), [selected, disabled]);
  const press = useCallback(() => {
    if (!disabled && (menu || !selected)) onChange(option.value);
  }, [disabled, selected, menu, onChange, option.value]);
  const keyDown = useCallback(
    (event: KeyboardEvent) => navigate?.(event, index),
    [navigate, index],
  );
  const keyboardProps = useMemo(
    () => (isWeb && !menu ? { onKeyDown: keyDown } : {}),
    [keyDown, menu],
  );
  const style = useCallback(
    ({ hovered, pressed, focused }: PressableStateCallbackType & { focused?: boolean }) => [
      styles.iconOption,
      (hovered || pressed) && styles.selected,
      focused && styles.focused,
      disabled && styles.disabled,
    ],
    [disabled],
  );
  // RN lacks the web menuitemradio role in its native Role union.
  const roleProps = useMemo(
    () =>
      isWeb
        ? ({ role: menu ? "menuitemradio" : "radio" } as unknown as Pick<PressableProps, "role">)
        : {},
    [menu],
  );
  const dataSet = useMemo(
    () => (menu ? { menuItem: "true", menuDisabled: disabled ? "true" : "false" } : undefined),
    [menu, disabled],
  );
  return (
    <Tooltip enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Pressable
          ref={ref}
          accessibilityRole="radio"
          {...roleProps}
          dataSet={dataSet}
          accessibilityLabel={t(option.labelKey)}
          accessibilityHint={t(option.descriptionKey)}
          accessibilityState={state}
          aria-checked={selected}
          aria-disabled={disabled}
          tabIndex={!menu && !disabled && selected ? 0 : -1}
          disabled={disabled}
          onPress={press}
          {...keyboardProps}
          style={style}
          testID={`${option.testID}-${menu ? "menu-radio" : "radio"}`}
        >
          <BehaviorIcon behavior={option.value} size={iconSize} selected={selected} />
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="top" testID={`${option.testID}-${menu ? "menu" : "inline"}-tooltip`}>
        <Text style={styles.tooltipText}>{t(option.labelKey)}</Text>
        <Text style={styles.tooltipText}>{t(option.descriptionKey)}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

function BehaviorMenu(props: SendBehaviorSelectorProps) {
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <BehaviorMenuTrigger
        value={props.value}
        disabled={props.disabled}
        iconSize={props.iconSize}
      />
      <DropdownMenuContent
        side="top"
        align="end"
        width={44}
        minWidth={44}
        horizontalPadding={0}
        testID="composer-send-behavior-menu-content"
      >
        <View
          style={styles.menuOptions}
          accessibilityRole="menu"
          accessibilityLabel={t("settings.general.defaultSend.label")}
        >
          {SEND_BEHAVIOR_OPTIONS.map((option, index) => (
            <BehaviorMenuOption
              key={option.value}
              option={option}
              index={index}
              value={props.value}
              onChange={props.onChange}
              disabled={props.disabled}
              iconSize={props.iconSize}
            />
          ))}
        </View>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BehaviorMenuTrigger({
  value,
  disabled,
  iconSize = ICON_SIZE.md,
}: Pick<SendBehaviorSelectorProps, "value" | "disabled" | "iconSize">) {
  const { t } = useTranslation();
  const { setOpen } = useMenuContext("BehaviorMenuTrigger");
  const [focused, setFocused] = useState(false);
  const focus = useCallback(() => setFocused(true), []);
  const blur = useCallback(() => setFocused(false), []);
  const option = SEND_BEHAVIOR_OPTIONS.find((item) => item.value === value)!;
  const keyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!disabled && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(true);
      }
    },
    [disabled, setOpen],
  );
  const keyboardProps = useMemo(() => (isWeb ? { onKeyDown: keyDown } : {}), [keyDown]);
  const style = useCallback(
    ({ pressed, hovered, open }: { pressed: boolean; hovered: boolean; open: boolean }) => [
      styles.iconOption,
      (hovered || pressed || open) && styles.selected,
      focused && styles.focused,
      disabled && styles.disabled,
    ],
    [disabled, focused],
  );
  return (
    <Tooltip enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <DropdownMenuTrigger
          accessibilityRole="button"
          accessibilityLabel={`Mode: ${t(option.labelKey)}`}
          aria-haspopup="menu"
          disabled={disabled}
          onFocus={focus}
          onBlur={blur}
          {...keyboardProps}
          style={style}
          testID="composer-send-behavior-menu-trigger"
        >
          <BehaviorIcon behavior={value} size={iconSize} />
        </DropdownMenuTrigger>
      </TooltipTrigger>
      <TooltipContent side="top" testID="composer-send-behavior-menu-trigger-tooltip">
        <Text style={styles.tooltipText}>{t(option.labelKey)}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

function BehaviorMenuOption({
  option,
  index,
  value,
  onChange,
  disabled,
  iconSize = ICON_SIZE.md,
}: SendBehaviorSelectorProps & { option: SendBehaviorOption; index: number }) {
  const { selectItem } = useMenuContext("BehaviorMenuOption");
  const select = useCallback(
    (next: SendBehavior) => selectItem(() => onChange(next), true),
    [selectItem, onChange],
  );
  return (
    <IconBehaviorOption
      option={option}
      index={index}
      selected={value === option.value}
      onChange={select}
      disabled={disabled ?? false}
      iconSize={iconSize}
      menu
    />
  );
}

function InlineBehaviorOption({
  option,
  selected,
  onSelect,
  iconSize,
  compact,
  disabled,
  expanded,
  testID,
}: {
  option: SendBehaviorOption;
  selected: boolean;
  onSelect: (value: SendBehavior) => void;
  iconSize: number;
  compact: boolean;
  disabled: boolean;
  expanded: boolean;
  testID: string;
}) {
  const { t } = useTranslation();
  const state = useMemo(() => ({ selected, expanded }), [expanded, selected]);
  const icon = useMemo(
    () => <BehaviorIcon behavior={option.value} size={iconSize} selected={selected} />,
    [iconSize, option.value, selected],
  );
  const buttonStyle = useMemo(() => [compact ? styles.compactButton : styles.button], [compact]);
  const handlePress = useCallback(() => onSelect(option.value), [onSelect, option.value]);
  return (
    <Tooltip enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          size={compact ? "md" : "sm"}
          variant="ghost"
          leftIcon={icon}
          style={buttonStyle}
          accessibilityLabel={expanded ? t(option.labelKey) : `Mode: ${t(option.labelKey)}`}
          accessibilityState={state}
          accessibilityHint={t(option.descriptionKey)}
          onPress={handlePress}
          disabled={disabled}
          testID={testID}
        />
      </TooltipTrigger>
      <TooltipContent side="top" testID={`${option.testID}-tooltip`}>
        <Text style={styles.tooltipText}>{t(option.labelKey)}</Text>
        <Text style={styles.tooltipText}>{t(option.descriptionKey)}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => ({
  iconOptions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1], flexShrink: 0 },
  menuOptions: { flexDirection: "column", alignItems: "center", gap: theme.spacing[1] },
  iconOption: {
    ...createControlGeometry(theme).controlRest,
    width: CONTROL_HEIGHTS.sm,
    height: CONTROL_HEIGHTS.sm,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.base,
  },
  disabled: { opacity: theme.opacity[50] },
  focused: createControlGeometry(theme).controlActive,
  options: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  button: { width: CONTROL_HEIGHTS.sm, paddingHorizontal: 0 },
  compactButton: { width: CONTROL_HEIGHTS.md, paddingHorizontal: 0 },
  selected: {
    backgroundColor: theme.colors.interactionHighlight,
    borderColor: theme.colors.borderAccent,
  },
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.base },
}));
