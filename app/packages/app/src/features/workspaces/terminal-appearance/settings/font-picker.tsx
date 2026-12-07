import { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings";
import { Combobox, ComboboxItem, type ComboboxProps } from "@/components/ui/combobox";
import { SelectFieldTrigger } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";

interface FontOption {
  id: string;
  label: string;
  value: string;
}

type RenderFontOption = NonNullable<ComboboxProps["renderOption"]>;

function TerminalFontOption({
  option,
  selected,
  active,
  onPress,
  field,
  fontFamily,
}: Parameters<RenderFontOption>[0] & {
  field: "fontFamily" | "fontSize";
  fontFamily: string | undefined;
}) {
  const labelStyle = useMemo(
    () => (field === "fontFamily" ? { fontFamily } : undefined),
    [field, fontFamily],
  );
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

export function TerminalFontPicker({
  field,
  label,
  value,
  options,
  disabled,
  error,
  onChange,
}: {
  field: "fontFamily" | "fontSize";
  label: string;
  value: string;
  options: FontOption[];
  disabled: boolean;
  error?: string;
  onChange(value: string): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<View>(null);
  const selectedOption = options.find((option) => option.value === value);
  const display = selectedOption?.label ?? value;
  const accessibilityState = useMemo(() => ({ expanded: open, disabled }), [open, disabled]);
  const triggerDisplay = useMemo(() => ({ label: display }), [display]);
  const toggleOpen = useCallback(() => setOpen((current) => !current), []);
  const selectOption = useCallback(
    (id: string) => onChange(options.find((option) => option.id === id)?.value ?? id),
    [onChange, options],
  );
  const renderOption = useCallback<RenderFontOption>(
    ({ option, selected, active, onPress }) => (
      <TerminalFontOption
        option={option}
        selected={selected}
        active={active}
        onPress={onPress}
        field={field}
        fontFamily={
          field === "fontFamily"
            ? options.find((candidate) => candidate.id === option.id)?.value || undefined
            : undefined
        }
      />
    ),
    [field, options],
  );
  return (
    <SettingsRow label={label} error={error} stackOnCompact>
      <View ref={anchorRef} collapsable={false}>
        <Pressable
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${label} (${display})`}
          accessibilityState={accessibilityState}
          testID={`terminal-appearance-${field}`}
          onPress={toggleOpen}
        >
          <SelectFieldTrigger
            display={triggerDisplay}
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
        searchPlaceholder={t(
          field === "fontFamily"
            ? "settings.appearance.fonts.searchPlaceholder"
            : "settings.appearance.fonts.searchSizePlaceholder",
        )}
        allowCustomValue
        customValuePrefix={t("settings.appearance.fonts.useCustomFont")}
        open={open && !disabled}
        onOpenChange={setOpen}
        anchorRef={anchorRef}
        onSelect={selectOption}
        renderOption={renderOption}
      />
    </SettingsRow>
  );
}
