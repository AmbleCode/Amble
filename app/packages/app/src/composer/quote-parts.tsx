// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit-desktop):
// QuotedParts in src/renderer/src/components/Transcript.tsx at 400e2399.
// Modified by Amble: React Native and translated labels.
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AppearanceText as Text } from "@/appearance/text";
import { quoteExcerpt, type QuotedPart } from "./quote";

/** The numbered quotes a sent message carried, each with its note underneath. */
export function QuotedParts({ parts }: { parts: readonly QuotedPart[] }) {
  const { t } = useTranslation();
  if (parts.length === 0) return null;
  return (
    <View
      style={styles.list}
      testID="quoted-parts"
      accessibilityLabel={t("quotes.replyingToParts", { count: parts.length })}
    >
      {parts.map((part, index) => (
        <View key={part.quote} style={styles.part} testID="quoted-part">
          <View style={styles.quoteRow}>
            <View style={styles.number}>
              <Text style={styles.numberText}>{index + 1}</Text>
            </View>
            <Text style={styles.quote} numberOfLines={3}>
              {quoteExcerpt(part.quote)}
            </Text>
          </View>
          {part.comment ? (
            <Text style={styles.comment} testID="quoted-part-comment">
              {part.comment}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { gap: theme.spacing[2], marginBottom: theme.spacing[2] },
  part: {
    gap: theme.spacing[1],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface1,
  },
  quoteRow: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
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
  quote: { flex: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  comment: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
