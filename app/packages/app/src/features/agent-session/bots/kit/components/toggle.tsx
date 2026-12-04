import { Switch } from "@/components/ui/switch";

/**
 * An on/off switch. `label` is what a screen reader says for it and is never drawn: the row around
 * the switch shows its own words.
 */
export function Toggle({
  value,
  onValueChange,
  disabled,
  label,
  testID,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
  testID?: string;
}) {
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      accessibilityLabel={label}
      testID={testID ?? label}
    />
  );
}
