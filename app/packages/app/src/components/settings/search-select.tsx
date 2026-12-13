import { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { SettingsRow } from "@/components/settings";
import { Combobox, ComboboxItem, type ComboboxProps } from "@/components/ui/combobox";
import { SelectFieldTrigger } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";

interface FontOption {
  id: string;
  label: string;
  value: string;
}
type OptionProps = Parameters<NonNullable<ComboboxProps["renderOption"]>>[0];
function SearchOption({
  option,
  selected,
  active,
  onPress,
  fontFamily,
}: OptionProps & { fontFamily?: string }) {
  const labelStyle = useMemo(() => (fontFamily ? { fontFamily } : undefined), [fontFamily]);
  return (
    <ComboboxItem
      label={option.label}
      selected={selected}
      active={active}
      onPress={onPress}
      labelStyle={labelStyle}
    />
  );
}

export function SettingsSearchSelect({
  testID,
  searchPlaceholder,
  customValuePrefix,
  fontPreview,
  label,
  value,
  options,
  disabled,
  error,
  onChange,
}: {
  testID?: string;
  searchPlaceholder: string;
  customValuePrefix: string;
  fontPreview?: boolean;
  label: string;
  value: string;
  options: FontOption[];
  disabled: boolean;
  error?: string;
  onChange(value: string): void;
}) {
  const compact = useIsCompactFormFactor();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<View>(null);
  const selectedOption = options.find((option) => option.value === value);
  const display = selectedOption?.label ?? value;
  const displayValue = useMemo(() => ({ label: display }), [display]);
  const accessibilityState = useMemo(() => ({ expanded: open, disabled }), [open, disabled]);
  const toggle = useCallback(() => setOpen((current) => !current), []);
  const select = useCallback(
    (id: string) => onChange(options.find((option) => option.id === id)?.value ?? id),
    [onChange, options],
  );
  const renderOption = useCallback(
    ({ option, selected, active, onPress }: OptionProps) => (
      <SearchOption
        option={option}
        selected={selected}
        active={active}
        onPress={onPress}
        fontFamily={
          fontPreview
            ? options.find((candidate) => candidate.id === option.id)?.value || undefined
            : undefined
        }
      />
    ),
    [fontPreview, options],
  );
  return (
    <SettingsRow label={label} error={error} stackOnCompact>
      <View ref={anchorRef} collapsable={false}>
        <Pressable
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${label} (${display})`}
          accessibilityState={accessibilityState}
          testID={testID}
          onPress={toggle}
        >
          <SelectFieldTrigger
            display={displayValue}
            placeholder={label}
            size={compact ? "md" : "sm"}
            active={open}
            disabled={disabled}
          />
        </Pressable>
      </View>
      <Combobox
        title={label}
        options={options}
        value={selectedOption?.id ?? ""}
        searchable
        searchPlaceholder={searchPlaceholder}
        allowCustomValue
        customValuePrefix={customValuePrefix}
        open={open && !disabled}
        onOpenChange={setOpen}
        anchorRef={anchorRef}
        onSelect={select}
        renderOption={renderOption}
      />
    </SettingsRow>
  );
}
