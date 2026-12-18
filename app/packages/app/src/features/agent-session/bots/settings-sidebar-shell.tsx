import type { ReactNode, Ref } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ChevronLeft, X } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { WindowChromeSafeArea } from "@/utils/desktop-window";

/**
 * The right-hand settings bar shared by a bot and a project: a centered title, a scrolling body and
 * an optional footer. The title row has a close button only when `close` is given: a bot's bar has
 * none, since its footer's Done is always in view. A bot's bar is its settings sections; a
 * project's bar adds the project's own sections (members, pages, Space, org chart) above its
 * Coordinator's bot settings, so the two stay one layout.
 */
export function SettingsSidebarShell({
  title,
  closeLabel,
  testID,
  closeTestID,
  close,
  back,
  footer,
  scrollRef,
  children,
}: {
  title: string;
  closeLabel?: string;
  testID: string;
  closeTestID?: string;
  close?(): void;
  back?: { label: string; onPress(): void };
  footer?: ReactNode;
  /** For an owner that scrolls the body to one of its sections. */
  scrollRef?: Ref<ScrollView>;
  children: ReactNode;
}) {
  return (
    <View style={styles.root} testID={testID}>
      {/* The bar can sit in the window's top-right corner, so the row stays clear of its controls. */}
      <WindowChromeSafeArea placement="inline" style={styles.header}>
        {/* As wide as the close button's place, so the title stays centred between the two. */}
        <View style={styles.headerStart}>
          {back ? (
            <Button
              size="sm"
              variant="ghost"
              leftIcon={ChevronLeft}
              accessibilityLabel={back.label}
              onPress={back.onPress}
              testID="bot-settings-back"
            />
          ) : null}
        </View>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <View style={styles.headerEnd}>
          {close ? (
            <Button
              size="sm"
              variant="ghost"
              leftIcon={X}
              accessibilityLabel={closeLabel}
              onPress={close}
              testID={closeTestID}
            />
          ) : null}
        </View>
      </WindowChromeSafeArea>
      <ScrollView
        ref={scrollRef}
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    minHeight: 0,
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface0,
  },
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  headerEnd: { minWidth: theme.spacing[8], flexShrink: 0, alignItems: "flex-end" },
  headerStart: { minWidth: theme.spacing[8], flexShrink: 0, alignItems: "flex-start" },
  title: {
    flex: 1,
    minWidth: 0,
    textAlign: "center",
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: { flex: 1, minHeight: 0 },
  bodyContent: { gap: theme.spacing[3] },
}));
