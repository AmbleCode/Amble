import type { ReactNode } from "react";
import { ScrollView, type StyleProp, type ViewStyle } from "react-native";
import { PreviewToolbarRow } from "./toolbar-layout";

const navigationScrollStyle = { flex: 1, minWidth: 0 };
const centeredNavigationStyle = { flexGrow: 1, justifyContent: "center" as const };

export interface PreviewHeaderProps {
  navigation: ReactNode;
  navigationStyle: StyleProp<ViewStyle>;
  children: ReactNode;
  enabled: boolean;
}

/** Native keeps its existing stacked chrome and touch targets. */
export function PreviewHeader({ navigation, navigationStyle, children }: PreviewHeaderProps) {
  return (
    <>
      <PreviewToolbarRow style={navigationStyle} testID="unified-preview-nav">
        <ScrollView
          horizontal
          contentContainerStyle={centeredNavigationStyle}
          showsHorizontalScrollIndicator={false}
          style={navigationScrollStyle}
        >
          {navigation}
        </ScrollView>
      </PreviewToolbarRow>
      {children}
    </>
  );
}
