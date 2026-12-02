import { useCallback } from "react";
import { DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import type { TrackpadSensitivity } from "./model";

export interface TrackpadSensitivityControlProps {
  value: TrackpadSensitivity;
  onChange(value: TrackpadSensitivity): void;
  disabled?: boolean;
}

function TrackpadSensitivityOption({
  option,
  selected,
  disabled,
  onChange,
}: {
  option: TrackpadSensitivity;
  selected: boolean;
  disabled: boolean;
  onChange(value: TrackpadSensitivity): void;
}) {
  const select = useCallback(() => onChange(option), [onChange, option]);
  return (
    <DropdownMenuItem
      selected={selected}
      disabled={disabled}
      onSelect={selected ? undefined : select}
    >
      {{ slower: "Slower", normal: "Normal", faster: "Faster" }[option]}
    </DropdownMenuItem>
  );
}

/** Menu fragment; the viewer retains input availability and preference ownership. */
export function TrackpadSensitivityControl({
  value,
  onChange,
  disabled = false,
}: TrackpadSensitivityControlProps) {
  return (
    <>
      <DropdownMenuLabel>Trackpad sensitivity</DropdownMenuLabel>
      {(["slower", "normal", "faster"] as const).map((option) => (
        <TrackpadSensitivityOption
          key={option}
          option={option}
          selected={value === option}
          disabled={disabled}
          onChange={onChange}
        />
      ))}
    </>
  );
}
