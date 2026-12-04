import { useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { classStyleOf } from "../class-style";
import { FieldContext } from "./field-context";

/**
 * A labelled field: a label, a control, a description and an error, stacked with the form
 * rhythm. Required, invalid and disabled reach the controls inside it.
 */
export function TextField({
  isRequired = false,
  isInvalid = false,
  isDisabled = false,
  className,
  children,
}: {
  isRequired?: boolean;
  isInvalid?: boolean;
  isDisabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const state = useMemo(
    () => ({ isRequired, isInvalid, isDisabled }),
    [isDisabled, isInvalid, isRequired],
  );
  return (
    <FieldContext.Provider value={state}>
      <View style={[styles.field, classStyleOf(className)]}>{children}</View>
    </FieldContext.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  field: { gap: theme.spacing[2] },
}));
