import type { ReactNode, Ref } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { X } from "lucide-react-native";
import { Button } from "@/components/ui/button";

/**
 * The right-hand settings bar shared by a bot and a project: a centered title with a close
 * button, a scrolling body and an optional footer. A bot's bar is its settings sections; a
 * project's bar adds the project's own sections (members, pages, Space, org chart) above its
 * Coordinator's bot settings, so the two stay one layout.
 */
export function SettingsSidebarShell({
  title,
  closeLabel,
  testID,
  closeTestID,
  close,
  footer,
  scrollRef,
  children,
}: {
  title: string;
  closeLabel: string;
  testID: string;
  closeTestID: string;
  close(): void;
  footer?: ReactNode;
  /** For an owner that scrolls the body to one of its sections. */
  scrollRef?: Ref<ScrollView>;
  children: ReactNode;
}) {
  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <View style={styles.close}>
          <Button
            size="sm"
            variant="ghost"
            leftIcon={X}
            accessibilityLabel={closeLabel}
            onPress={close}
            testID={closeTestID}
          />
        </View>
      </View>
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
  header: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  close: { position: "absolute", right: 0 },
  body: { flex: 1, minHeight: 0 },
  bodyContent: { gap: theme.spacing[3] },
}));
