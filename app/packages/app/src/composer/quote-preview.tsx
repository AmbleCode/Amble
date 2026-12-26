// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit):
// the numbered quote cards in src/renderer/src/components/Composer.tsx at 400e2399 and
// replyReferenceChip in Conduit/Views/Components/ComposerBar.swift.
// Modified by Amble: React Native and a note field under each quote.
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import TextQuote from "lucide-react-native/icons/text-quote";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { AppearanceText as Text } from "@/appearance/text";
import { useRewindComposerRestore } from "@/components/rewind/composer-restore";
import { FormTextInput } from "@/components/ui/form-field";
import { quoteExcerpt } from "./quote";
import { Button } from "@/components/ui/button";

const ThemedTextQuote = withUnistyles(TextQuote);
const quoteIconMapping = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foregroundMuted,
});

export function ComposerQuotePreview({ compact }: { compact: boolean }) {
  const { t } = useTranslation();
  const composer = useRewindComposerRestore();
  if (!composer || composer.quotes.length === 0) return null;

  return (
    <View style={styles.list} testID="composer-quote-preview">
      {composer.quotes.map((quote, index) => (
        <View key={quote.text} style={styles.card}>
          <View style={styles.row}>
            <View style={styles.number}>
              <Text style={styles.numberText}>{index + 1}</Text>
            </View>
            <ThemedTextQuote uniProps={quoteIconMapping} />
            <View style={styles.copy}>
              <Text style={styles.label} numberOfLines={1}>
                {t("quotes.label")}
              </Text>
              <Text style={styles.excerpt} numberOfLines={compact ? 1 : 2}>
                {quoteExcerpt(quote.text)}
              </Text>
            </View>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={X}
              accessibilityLabel={t("quotes.removeNumber", { number: index + 1 })}
              onPress={() => composer.removeQuote(index)}
              style={styles.remove}
            />
          </View>
          <FormTextInput
            initialValue={quote.comment ?? ""}
            onChangeText={(comment) => composer.setQuoteComment(index, comment)}
            placeholder={t("quotes.notePlaceholder")}
            placeholderTextColor="#8a8a93"
            multiline
            style={styles.note}
            accessibilityLabel={t("quotes.noteLabel", { number: index + 1 })}
            testID={`composer-quote-note-${index}`}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { gap: theme.spacing[2], paddingBottom: theme.spacing[1] },
  card: {
    gap: theme.spacing[1],
    paddingStart: theme.spacing[3],
    paddingEnd: theme.spacing[1],
    paddingVertical: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.borderAccent,
    borderWidth: theme.borderWidth[1],
    borderRadius: theme.borderRadius.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  number: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface3,
  },
  numberText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  copy: { flex: 1, minWidth: 0 },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  excerpt: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  remove: { minWidth: 44, minHeight: 44 },
  note: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface2,
    minHeight: 34,
  },
}));
