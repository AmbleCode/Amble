import { createContext, useCallback, useState, type ReactNode } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";

// Two readable columns must fit inside the actual Settings detail, not the window.
const TWO_COLUMN_MIN_WIDTH = 640;
export const ToolsCatalogColumns = createContext(false);

export interface ToolsCatalogLayoutProps {
  children: ReactNode;
  testID?: string;
}

export function ToolsCatalogLayout({ children, testID }: ToolsCatalogLayoutProps) {
  const [twoColumns, setTwoColumns] = useState(false);
  const measure = useCallback((event: LayoutChangeEvent) => {
    setTwoColumns(event.nativeEvent.layout.width >= TWO_COLUMN_MIN_WIDTH);
  }, []);

  return (
    <ToolsCatalogColumns.Provider value={twoColumns}>
      <View
        onLayout={measure}
        style={[styles.layout, twoColumns ? styles.columns : styles.stacked]}
        testID={testID}
      >
        {children}
      </View>
    </ToolsCatalogColumns.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  layout: {
    width: "100%",
    minWidth: 0,
    alignItems: "flex-start",
    gap: theme.spacing[4],
  },
  columns: { flexDirection: "row", alignItems: "stretch" },
  stacked: { flexDirection: "column" },
}));
