// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  Children,
  isValidElement,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type {
  SettingsRowProps,
  SettingsSwitchProps,
  SettingsSelectProps,
  SettingsInputProps,
  SettingsActionProps,
} from "@getpaseo/plugin/client/ui";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { useIsCompactFormFactor } from "@/constants/layout";
import { settingsStyles } from "@/styles/settings";
import { ControlSizeProvider } from "@/components/ui/control-size";
import { ExternalLink, type ExternalLinkProps } from "@/components/ui/external-link";
import { useSettingsCardStyle } from "./card-style";
import { useSettingsRowLayout } from "./row-density";
import { RowHintLine, type SettingsRowHintStatus } from "./row-header";
import { SettingsRowMenu } from "./row-menu";
import { SettingsRowTitle } from "./row-label";
export { SettingsRowChildren } from "./row-children";
export { SettingsRowMenu } from "./row-menu";
export { SettingsGroup } from "./headings/settings-group";
export { SettingsBlock, SettingsSection } from "./headings/settings-section";
export { SettingsCollapsibleRow } from "./collapsible-row";
export { SettingsDetailRow } from "./detail-row";
export type { SettingsRowHintStatus } from "./row-header";
export { SettingsAddRow } from "./add-row";
export { SettingsBackLink, SettingsDetailHeader } from "./detail-header";
export { SettingsInfoTip } from "./headings/settings-info-tip";
export { ListSettingsRows, MenuSettingsRows } from "./row-density";

/**
 * What app screens can add to a plugin-facing row: an accessory beside the label, such as an info
 * tip, an icon before the label, and a link to a page outside the app under the hint.
 */
interface AppRowExtras {
  /** Decorative mark before the label; labelAccessory follows the label. */
  labelIcon?: ReactNode;
  labelAccessory?: ReactNode;
  /** Put the control below its label in constrained containers, including desktop popovers. */
  layout?: "inline" | "stacked";
  /** Give a wide trailing choice its own line on narrow screens. */
  stackOnCompact?: boolean;
  /** An icon before the label, such as the thing the row is about. */
  leading?: ReactNode;
  /** A page outside the app that helps with this row, drawn under the hint as "Label ↗". */
  link?: Pick<ExternalLinkProps, "href" | "label" | "accessibilityLabel">;
  errorTestID?: string;
  /** Marks a text hint as work under way, a fault, or a value still loading. */
  hintStatus?: SettingsRowHintStatus;
}

interface AppSettingsRowProps extends Omit<SettingsRowProps, "hint" | "label">, AppRowExtras {
  /** Missing on a row that is only a hint, such as an empty state. */
  label?: string;
  hint?: ReactNode;
}

export function SettingsCard({ children, testID }: { children: ReactNode; testID?: string }) {
  const cardStyle = useSettingsCardStyle();
  return (
    <View style={cardStyle} testID={testID}>
      {Children.toArray(children).map((child, index) => (
        <View
          key={isValidElement(child) ? child.key : index}
          style={index ? settingsStyles.rowBorder : undefined}
        >
          {child}
        </View>
      ))}
    </View>
  );
}

export function SettingsRow({
  label,
  labelIcon,
  leading,
  labelAccessory,
  layout: rowLayout = "inline",
  stackOnCompact = false,
  hint,
  hintStatus,
  link,
  error,
  errorTestID,
  children,
  testID,
}: AppSettingsRowProps) {
  const compact = useIsCompactFormFactor();
  const layout = useSettingsRowLayout();
  const stacked = rowLayout === "stacked" || (compact && stackOnCompact);
  const rowStyle = useMemo(
    () => [layout.row, compact && styles.compactRow, stacked && styles.stackedRow],
    [compact, layout, stacked],
  );
  return (
    <View style={rowStyle} testID={testID}>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={[styles.label, stacked && styles.stackedLabel]}>
        {label && labelIcon ? (
          <View style={styles.labelRow}>
            {labelIcon}
            <SettingsRowTitle label={label} accessory={labelAccessory} />
          </View>
        ) : null}
        {label && !labelIcon ? <SettingsRowTitle label={label} accessory={labelAccessory} /> : null}
        {hintStatus ? (
          <RowHintLine
            hint={typeof hint === "string" ? hint : undefined}
            status={hintStatus}
            hintStyle={layout.hint}
          />
        ) : typeof hint === "string" ? (
          <Text style={layout.hint}>{hint}</Text>
        ) : (
          hint
        )}
        {link ? (
          <View style={styles.link}>
            <ExternalLink {...link} />
          </View>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={settingsStyles.rowError} testID={errorTestID}>
            {error}
          </Text>
        ) : null}
      </View>
      {children ? (
        <View style={[styles.control, stacked && styles.stackedControl]}>
          <ControlSizeProvider size={layout.controlSize}>{children}</ControlSizeProvider>
        </View>
      ) : null}
    </View>
  );
}

/** Actions on what a switch row turns on, in a kebab menu before the switch. */
export interface SettingsSwitchMenu {
  /** Names the menu for assistive tech and the tooltip, such as "OAuth actions". */
  label: string;
  /** `DropdownMenuItem`s. */
  items: ReactNode;
  testID?: string;
}

/** A switch row. App screens may pass `null` while the value is not known yet; see `Switch`. */
export function SettingsSwitch({
  value,
  onValueChange,
  disabled,
  menu,
  ...row
}: Omit<SettingsSwitchProps, "onValueChange" | "value"> &
  Partial<Pick<SettingsSwitchProps, "onValueChange">> &
  AppRowExtras & { value: boolean | null; menu?: SettingsSwitchMenu }) {
  const control = (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      accessibilityLabel={row.label}
    />
  );
  if (!menu) {
    return <SettingsRow {...row}>{control}</SettingsRow>;
  }
  // The switch keeps the trailing rail, so it lines up with the switches in the rows around it.
  return (
    <SettingsRow {...row}>
      <View style={styles.switchWithMenu}>
        <SettingsRowMenu label={menu.label} inline testID={menu.testID}>
          {menu.items}
        </SettingsRowMenu>
        {control}
      </View>
    </SettingsRow>
  );
}

function SettingsOption<Value extends string>({
  option,
  selected,
  onValueChange,
}: {
  option: { label: string; value: Value };
  selected: boolean;
  onValueChange(value: Value): void;
}) {
  const select = useCallback(() => onValueChange(option.value), [onValueChange, option.value]);
  return (
    <DropdownMenuItem selected={selected} onSelect={select}>
      {option.label}
    </DropdownMenuItem>
  );
}

export function SettingsSelect<Value extends string>({
  value,
  options,
  onValueChange,
  disabled,
  ...row
}: SettingsSelectProps<Value> & AppRowExtras) {
  const selectedLabel = options.find((option) => option.value === value)?.label ?? value;
  return (
    <SettingsRow {...row}>
      <DropdownMenu>
        <DropdownTrigger
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${row.label}: ${selectedLabel}`}
        >
          {selectedLabel}
        </DropdownTrigger>
        <DropdownMenuContent side="bottom" align="end" width={220} scrollable>
          {options.map((option) => (
            <SettingsOption
              key={option.value}
              option={option}
              selected={option.value === value}
              onValueChange={onValueChange}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </SettingsRow>
  );
}

export function SettingsInput({
  initialValue,
  onChangeText,
  placeholder,
  disabled,
  secureTextEntry,
  ref,
  ...row
}: SettingsInputProps & AppRowExtras) {
  const compact = useIsCompactFormFactor();
  const input = useRef<EditingTextInputHandle>(null);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => input.current?.focus(),
      blur: () => input.current?.blur(),
      getText: () => input.current?.getText() ?? "",
      replaceText: (text) => input.current?.replaceText(text),
    }),
    [],
  );
  return (
    <SettingsRow {...row}>
      <FormTextInput
        ref={input}
        initialValue={initialValue}
        onChangeText={onChangeText}
        placeholder={placeholder}
        editable={!disabled}
        secureTextEntry={secureTextEntry}
        accessibilityLabel={row.label}
        size={compact ? "md" : undefined}
        style={styles.input}
      />
    </SettingsRow>
  );
}

export function SettingsAction({
  actionLabel,
  onPress,
  disabled,
  ...row
}: SettingsActionProps & AppRowExtras) {
  return (
    <SettingsRow {...row}>
      <Button variant="outline" onPress={onPress} disabled={disabled}>
        {actionLabel}
      </Button>
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  switchWithMenu: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  // A control that wraps under the label gets space above it. Across the row, the leading slot and
  // the label already carry their own margins, so a column gap would double them.
  compactRow: { flexWrap: "wrap", rowGap: theme.spacing[3] },
  stackedRow: {
    flexDirection: "column",
    // Compact inline rows wrap horizontally; stacked controls must stay below
    // their labels rather than forming clipped columns under height pressure.
    flexWrap: "nowrap",
    alignItems: "stretch",
    gap: theme.spacing[3],
  },
  labelRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  stackedLabel: { flexBasis: "auto", width: "100%", marginRight: 0 },
  stackedControl: { width: "100%", alignSelf: "stretch" },
  // The same leading slot as `SettingsRowHeader`, so icons and labels share rails across row kinds.
  leading: { marginRight: theme.spacing[3], alignItems: "center", justifyContent: "center" },
  label: { flexGrow: 1, flexShrink: 1, flexBasis: 160, marginRight: theme.spacing[3] },
  link: { alignItems: "flex-start", marginTop: theme.spacing[1] },
  control: { flexShrink: 1, maxWidth: "100%" },
  input: { minWidth: 180 },
}));
