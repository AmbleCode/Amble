import { createContext, useContext, useMemo, type ReactNode } from "react";
import {
  RefreshControl,
  View,
  type FlatListProps,
  type RefreshControlProps,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { FlatList, ScrollView } from "@/components/ui/scroll-view";
import type { Theme } from "@/styles/theme";
import { classStyleOf } from "../compat/class-style";
import { botsColor } from "../tokens";

/** The reading column every Bots page sits in (`DESIGN.md` §3 Widths). */
export const READING_WIDTH = 720;

/**
 * Set where the place shown in is as tall as what it holds, such as a form in a sheet: the screen
 * then takes its content's height and leaves scrolling to that place.
 */
export const ContentSizedScreen = createContext(false);

/** A screen's ground: the panel color, filling the place it is shown in. */
export function Screen({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const fitted = useContext(ContentSizedScreen);
  return (
    <View style={[fitted ? null : styles.screen, classStyleOf(className), style]}>{children}</View>
  );
}

/**
 * A screen that scrolls: a short page of sections or a form, in the reading column, with pull to
 * refresh when it can load again. A long list is `ScreenList` instead. The class names a shared
 * screen gives it shape the column its sections sit in.
 */
export function ScrollScreen({
  children,
  refreshing,
  onRefresh,
  className,
  style,
  testID,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  className?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const fitted = useContext(ContentSizedScreen);
  const refresh = useMemo(
    () =>
      onRefresh ? <Refresh refreshing={Boolean(refreshing)} onRefresh={onRefresh} /> : undefined,
    [onRefresh, refreshing],
  );
  if (fitted) {
    return (
      <View testID={testID}>
        <View style={[styles.column, classStyleOf(className), style]}>{children}</View>
      </View>
    );
  }
  return (
    <View style={styles.screen} testID={testID}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={refresh}
      >
        <View style={[styles.column, classStyleOf(className), style]}>{children}</View>
      </ScrollView>
    </View>
  );
}

/**
 * A screen's long list, in the reading column. It takes what a `FlatList` takes, and the class
 * names shared screens give it.
 */
export function ScreenList<Item>({
  className,
  contentContainerClassName,
  ...props
}: FlatListProps<Item> & { className?: string; contentContainerClassName?: string }) {
  return (
    <FlatList
      {...props}
      style={[styles.fill, classStyleOf(className), props.style]}
      contentContainerStyle={[
        styles.listContent,
        classStyleOf(contentContainerClassName),
        props.contentContainerStyle,
      ]}
    />
  );
}

/** A screen's own scroll view, for a page that is not a `ScrollScreen`. */
export function ScreenScrollView(props: ScrollViewProps) {
  return (
    <ScrollView
      {...props}
      style={[styles.fill, props.style]}
      contentContainerStyle={[styles.listContent, props.contentContainerStyle]}
    />
  );
}

const QuietRefreshControl = withUnistyles(RefreshControl, (theme: Theme) => ({
  tintColor: botsColor(theme, "muted-foreground"),
  colors: [botsColor(theme, "muted-foreground")],
}));

/** Pull to refresh, its spinner in the quiet text color. */
export function Refresh(props: RefreshControlProps) {
  return <QuietRefreshControl {...props} />;
}

const styles = StyleSheet.create((theme) => ({
  screen: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  fill: { flex: 1, minHeight: 0 },
  scrollContent: {
    flexGrow: 1,
    alignItems: "center",
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[6],
    paddingBottom: theme.spacing[12],
  },
  column: { width: "100%", maxWidth: READING_WIDTH, gap: theme.spacing[6] },
  listContent: { width: "100%", maxWidth: READING_WIDTH, alignSelf: "center" },
}));
