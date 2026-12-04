import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { pressedByPerson } from "../../seams/person";

/** The one main action a surface goes on with: the app's filled button (`DESIGN.md` §4). */
export function PrimaryButton({
  children,
  onPress,
  disabled = false,
  loading,
  leading,
  testID,
}: {
  children: string;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  /** What sits before the label: a tick once a step is done. */
  leading?: ReactElement;
  testID?: string;
}) {
  return (
    <Button
      variant="default"
      leftIcon={leading ?? null}
      disabled={disabled}
      loading={loading}
      onPress={pressedByPerson(onPress)}
      testID={testID}
    >
      {children}
    </Button>
  );
}
