// The platform's own controls. `Host` lays its child out with the page; `Switch` is the app's
// switch. Platform modifiers are ignored: the app's controls carry their own accessible names.
import type { ReactNode } from "react";
import { Switch as AppSwitch } from "@/components/ui/switch";

export function Host({ children }: { children: ReactNode; matchContents?: boolean }) {
  return children;
}

export function Switch({
  value,
  onValueChange,
  disabled,
  testID,
  label,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
  label?: string;
  modifiers?: unknown[];
}) {
  return (
    <AppSwitch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      accessibilityLabel={label ?? testID}
      testID={testID}
    />
  );
}
