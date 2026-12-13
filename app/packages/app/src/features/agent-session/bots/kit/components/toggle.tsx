import { Switch } from "@/components/ui/switch";
import { translateLabel, useBotsLocale } from "../strings";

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
  const locale = useBotsLocale();
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      accessibilityLabel={translateLabel(label, locale)}
      testID={testID ?? label}
    />
  );
}
