// Adapted from bb plugins/side-chat (MIT, Copyright (c) 2026 Michael Yong,
// https://github.com/get-bb/bb, commit feac1ee3f2bd688486932c96b30e91faefe5bd5f).
import { memo, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import CornerDownRight from "lucide-react-native/icons/corner-down-right";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { ICON_SIZE, type Theme } from "@/styles/theme";

const ThemedCornerDownRight = withUnistyles(CornerDownRight);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const COLLAPSE_THRESHOLD_CHARS = 180;
const COLLAPSE_THRESHOLD_LINES = 3;

function needsTruncation(text: string): boolean {
  if (text.length > COLLAPSE_THRESHOLD_CHARS) return true;
  let newlines = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "\n") {
      newlines += 1;
      if (newlines >= COLLAPSE_THRESHOLD_LINES) return true;
    }
  }
  return false;
}

export const SideChatAnchorBanner = memo(function SideChatAnchorBanner({
  anchorText,
}: {
  anchorText: string;
}) {
  const { t } = useTranslation();
  const trimmed = anchorText.trim();
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded((prev) => !prev), []);

  if (trimmed.length === 0) {
    return null;
  }

  const expandable = needsTruncation(trimmed);
  const toggleLabel = expanded ? t("sideChat.collapseMessage") : t("sideChat.showFullMessage");

  return (
    <View style={styles.container} testID="side-chat-anchor-banner">
      <View style={styles.header}>
        <ThemedCornerDownRight size={ICON_SIZE.xs} uniProps={mutedIconMapping} />
        <Text style={styles.label}>{t("sideChat.askingAbout")}</Text>
      </View>
      {expandable ? (
        <PressHighlight
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={toggleLabel}
          style={styles.card}
          testID="side-chat-anchor-toggle"
        >
          <Text
            style={styles.quote}
            numberOfLines={expanded ? undefined : COLLAPSE_THRESHOLD_LINES}
          >
            {trimmed}
          </Text>
        </PressHighlight>
      ) : (
        <View style={styles.card}>
          <Text style={styles.quote}>{trimmed}</Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  container: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    paddingBottom: theme.spacing[2],
    gap: theme.spacing[1],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  label: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  card: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  quote: {
    fontSize: theme.fontSize.sm,
    lineHeight: Math.round(theme.fontSize.sm * 1.4),
    color: theme.colors.foreground,
  },
}));
