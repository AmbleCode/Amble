import { View } from "react-native";
import { SegmentedControl } from "@/components/ui/segmented-control";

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
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <SegmentedControl
        options={options}
        value={value}
        onValueChange={onChange}
        variant="grouped"
        fill
        testID={testID}
      />
    </View>
  );
}
