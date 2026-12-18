// The new Bots layout draws its own headers, so it keeps them clear of the status bar and notch
// itself, once, for every place it shows. The phone's tab bar keeps the bottom edge.
import { useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../kit/tokens";

export function BotsSafeArea({ children }: { children: ReactNode }) {
  const { top } = useSafeAreaInsets();
  const style = useMemo(() => [styles.root, { paddingTop: top }], [top]);
  return (
    <View style={style} testID="bots-next-safe-area">
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: botsColor(theme, "background") },
}));
