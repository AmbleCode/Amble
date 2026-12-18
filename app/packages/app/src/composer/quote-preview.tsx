// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit):
// replyReferenceChip in Conduit/Views/Components/ComposerBar.swift (revision d5fb400cdcf6852d751c7ebe36990ca68271b9a8).
// Modified by Amble: React Native and a preview of the editable Markdown draft.
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { TextQuote, X } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { AppearanceText as Text } from "@/appearance/text";
import { useRewindComposerRestore } from "@/components/rewind/composer-restore";
import { Button } from "@/components/ui/button";

const ThemedTextQuote = withUnistyles(TextQuote);
const quoteIconMapping = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foregroundMuted,
});

export function ComposerQuotePreview({ compact }: { compact: boolean }) {
  const composer = useRewindComposerRestore();
  const { t } = useTranslation();
  const preview = composer?.quotePreview;
  const active = () =>
    Boolean(
      preview && composer?.textSource.getSnapshot().startsWith(preview.prefix + preview.inserted),
    );
  const visible = useSyncExternalStore(composer?.textSource.subscribe ?? idleSubscription, active);
  if (!composer || !preview || !visible) return null;

  return (
    <View style={styles.row} testID="composer-quote-preview">
      <ThemedTextQuote uniProps={quoteIconMapping} />
      <View style={styles.copy}>
        <Text style={styles.label}>{t("phone.quote")}</Text>
        <Text style={styles.excerpt} numberOfLines={compact ? 1 : 2}>
          {preview.excerpt}
        </Text>
      </View>
      <Button
        variant="ghost"
        size="sm"
        leftIcon={X}
        accessibilityLabel={t("phone.removeQuote")}
        onPress={composer.removeQuote}
        style={styles.remove}
      />
    </View>
  );
}

function idleSubscription() {
  return () => {};
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingStart: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.borderAccent,
    borderWidth: theme.borderWidth[1],
    borderRadius: theme.borderRadius.md,
  },
  copy: { flex: 1, minWidth: 0, paddingVertical: theme.spacing[2] },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  excerpt: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  remove: { minWidth: 44, minHeight: 44 },
}));
