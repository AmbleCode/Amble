import { useCallback } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";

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
      <DropdownTrigger
        size="sm"
        accessibilityLabel={`${label}: ${chosen?.label ?? ""}`}
        testID={testID}
      >
        {chosen?.label ?? label}
      </DropdownTrigger>
      <DropdownMenuContent side="bottom" align="start" width={240}>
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
