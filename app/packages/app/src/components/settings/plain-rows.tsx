import { Children, isValidElement, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

/**
 * Rows that sit on the surface behind them instead of in a card: no border and no fill, a hairline
 * between rows (or spacing alone with `divided={false}`). Use it where a card would hold a single
 * item, or where rows read well on the background; keep `SettingsCard` for a set that genuinely
 * belongs together. The negative inset puts each row's text on the section title's rail, since a
 * settings row pads itself for a card.
 */
export function SettingsPlainRows({
  children,
  divided = true,
  testID,
}: {
  children: ReactNode;
  divided?: boolean;
  testID?: string;
}) {
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group} testID={testID}>
      {items.map((child, index) => (
        <View
          key={isValidElement(child) ? (child.key ?? index) : index}
          style={index && divided ? styles.divider : undefined}
        >
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: {
    marginHorizontal: -theme.spacing[3],
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
}));
