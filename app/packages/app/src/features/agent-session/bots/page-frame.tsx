import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ArrowLeft } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";

/**
 * A full page in the Bots main area, beside the sidebar. It replaces the sheets that Scheduled &
 * activity, Memories & research, settings and each bot panel used to open: a Back button and a
 * title over a scrolling body, with no modal on top of the work.
 */
export function BotsPageFrame({
  title,
  onBack,
  testID,
  fill = false,
  children,
}: {
  title: string;
  onBack(): void;
  testID?: string;
  /** Fill the page edge to edge instead of scrolling a centred column (a live call). */
  fill?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.header}>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={ArrowLeft}
          accessibilityLabel={t("Back")}
          onPress={onBack}
          testID="song-page-back"
        >
          {t("Back")}
        </Button>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {fill ? (
        <View style={styles.fill}>{children}</View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.column}>{children}</View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minWidth: 0, minHeight: 0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  scroll: { flex: 1, minHeight: 0 },
  fill: {
    flex: 1,
    minHeight: 0,
    padding: theme.spacing[3],
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  content: { flexGrow: 1, alignItems: "center", padding: theme.spacing[4] },
  column: { width: "100%", maxWidth: 780, gap: theme.spacing[4] },
}));
