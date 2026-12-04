import { createContext, useContext } from "react";

/** What a text field tells the controls inside it. */
export interface FieldState {
  isRequired: boolean;
  isInvalid: boolean;
  isDisabled: boolean;
}

export const FieldContext = createContext<FieldState>({
  isRequired: false,
  isInvalid: false,
  isDisabled: false,
});

export function useFieldState(): FieldState {
  return useContext(FieldContext);
}
