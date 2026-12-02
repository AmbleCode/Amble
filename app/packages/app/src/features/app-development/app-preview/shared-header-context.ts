import { createContext, useContext, type Ref } from "react";
import type { View, ViewStyle } from "react-native";

export const PreviewHeaderContext = createContext<{
  toolbarRef: Ref<View>;
  toolbarStyle?: ViewStyle;
} | null>(null);

export function useSharedPreviewHeader(enabled: boolean) {
  const header = useContext(PreviewHeaderContext);
  return enabled ? header : null;
}
