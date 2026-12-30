import { useCallback } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface FilterOption {
  value: string;
  label: string;
}

/** One filter as a menu; the trigger reads the chosen value. */
export function FilterMenu({
  label,
  value,
  options,
  onChange,
  testID,
}: {
  label: string;
  value: string;
  options: readonly FilterOption[];
  onChange: (value: string) => void;
  testID: string;
}) {
  const chosen = options.find((option) => option.value === value) ?? options[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${chosen?.label ?? ""}`}
        style={styles.trigger}
        testID={testID}
      >
        <Text style={styles.text}>{chosen?.label} ▾</Text>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="start" width={220}>
        {options.map((option) => (
          <FilterItem key={option.value} option={option} chosen={value} onChange={onChange} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FilterItem({
  option,
  chosen,
  onChange,
}: {
  option: FilterOption;
  chosen: string;
  onChange: (value: string) => void;
}) {
  const select = useCallback(() => onChange(option.value), [onChange, option.value]);
  return (
    <DropdownMenuItem onSelect={select} selected={chosen === option.value}>
      {option.label}
    </DropdownMenuItem>
  );
}

const styles = StyleSheet.create((theme) => ({
  trigger: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
