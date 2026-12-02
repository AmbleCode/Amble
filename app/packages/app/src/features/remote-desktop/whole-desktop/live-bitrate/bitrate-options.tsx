import { useCallback } from "react";
import { DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";

function BitrateOption({
  value,
  selected,
  disabled,
  onSelect,
}: {
  value: number | null;
  selected: boolean;
  disabled: boolean;
  onSelect(value: number | null): void;
}) {
  const choose = useCallback(() => onSelect(value), [value, onSelect]);
  return (
    <DropdownMenuItem
      selected={selected}
      disabled={disabled}
      onSelect={selected ? undefined : choose}
    >
      {value === null ? "Automatic bitrate" : `Up to ${value / 1000} Mbps`}
    </DropdownMenuItem>
  );
}

export function DesktopBitrateOptions({
  value,
  maximum,
  liveUpdate,
  disabled,
  onSelect,
}: {
  value: number | null;
  maximum: number;
  liveUpdate: boolean;
  disabled: boolean;
  onSelect(value: number | null): void;
}) {
  const choices: Array<number | null> = [
    null,
    ...Array.from(
      new Set([
        1_000,
        3_000,
        5_000,
        8_000,
        15_000,
        30_000,
        maximum,
        ...(value === null ? [] : [value]),
      ]),
    )
      .filter((choice) => choice >= 1_000 && choice <= maximum)
      .sort((a, b) => a - b),
  ];
  return (
    <>
      <DropdownMenuLabel>
        {liveUpdate
          ? "Bitrate ceiling · Applies while viewing"
          : "Bitrate ceiling · Reconnects this view"}
      </DropdownMenuLabel>
      {choices.map((choice) => (
        <BitrateOption
          key={choice ?? "auto"}
          value={choice}
          selected={choice === value}
          disabled={disabled}
          onSelect={onSelect}
        />
      ))}
      <DropdownMenuLabel>
        Higher ceilings allow more bandwidth. Actual use adapts to the connection.
      </DropdownMenuLabel>
    </>
  );
}
