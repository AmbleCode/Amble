// The platform segmented control, drawn by the app's: its values, the chosen index, and a change
// reported with the chosen index.
import { useCallback, useMemo } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { SegmentedControl as AppSegmentedControl } from "@/components/ui/segmented-control";

export interface SegmentChangeEvent {
  nativeEvent: { selectedSegmentIndex: number; value: string };
}

export default function SegmentedControl({
  values,
  selectedIndex,
  onChange,
  accessibilityLabel,
  enabled = true,
  style,
  testID,
}: {
  values: string[];
  selectedIndex: number;
  onChange?: (event: SegmentChangeEvent) => void;
  accessibilityLabel?: string;
  enabled?: boolean;
  appearance?: "light" | "dark";
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const options = useMemo(
    () => values.map((label, index) => ({ value: String(index), label, disabled: !enabled })),
    [enabled, values],
  );
  const change = useCallback(
    (value: string) =>
      onChange?.({
        nativeEvent: { selectedSegmentIndex: Number(value), value: values[Number(value)] ?? "" },
      }),
    [onChange, values],
  );
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={style}>
      <AppSegmentedControl
        options={options}
        value={String(selectedIndex)}
        onValueChange={change}
        variant="grouped"
        fill
        testID={testID}
      />
    </View>
  );
}
