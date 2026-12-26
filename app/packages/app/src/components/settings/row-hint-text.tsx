import type { ReactNode } from "react";
import { AppearanceText as Text } from "@/appearance/text";
import { useSettingsRowLayout } from "./row-density";

/** One line of a settings row hint, for a row that says more than one thing under its label. */
export function RowHintText({ children, testID }: { children: ReactNode; testID?: string }) {
  const { hint } = useSettingsRowLayout();
  return (
    <Text style={hint} testID={testID}>
      {children}
    </Text>
  );
}
