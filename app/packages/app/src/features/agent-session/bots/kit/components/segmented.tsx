import { View } from "react-native";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { translateLabel, translateSource, useBotsLocale } from "../strings";

/** A choice between two to four views of one thing, on the app's segmented control. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  testID,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  testID?: string;
}) {
  const locale = useBotsLocale();
  const shown = options.map((option) => ({
    ...option,
    label: translateSource(option.label, locale),
  }));
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={translateLabel(label, locale)}>
      <SegmentedControl
        options={shown}
        value={value}
        onValueChange={onChange}
        variant="grouped"
        fill
        testID={testID}
      />
    </View>
  );
}
