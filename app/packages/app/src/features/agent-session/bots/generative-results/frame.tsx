import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { GenerativeBasis, GenerativeTone } from "@getpaseo/protocol/song-generative-results";
import { botsGenerativeResources } from "@/i18n/resources/bots-generative";

const DEFAULTS: Record<string, string> = botsGenerativeResources.en;

export function useGenerativeText() {
  const { t } = useTranslation();
  return (key: keyof typeof botsGenerativeResources.en, values?: Record<string, unknown>) =>
    t(`botsGenerative.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });
}

/** A list with a stable key per entry; entries that read the same are told apart by their order. */
export function keyed<T>(items: readonly T[], name: (item: T) => string) {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = name(item);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return { item, key: `${base}#${count}` };
  });
}

/** A short word whose colour follows how it reads. The word itself always carries the meaning. */
export function ToneBadge({ text, tone }: { text: string; tone?: GenerativeTone }) {
  return (
    <Text
      style={[
        styles.badge,
        tone === "positive" && styles.positive,
        tone === "caution" && styles.cautionTone,
        tone === "negative" && styles.negative,
      ]}
    >
      {text}
    </Text>
  );
}

/** The shared card: a title, an optional line saying what to take from it, and the content. */
export function CardFrame({
  title,
  caption,
  badge,
  tone,
  testID,
  children,
}: {
  title?: string;
  caption?: string;
  badge?: string;
  tone?: GenerativeTone;
  testID: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.card} testID={testID}>
      {title || badge ? (
        <View style={styles.header}>
          {title ? (
            <Text accessibilityRole="header" selectable style={styles.title}>
              {title}
            </Text>
          ) : null}
          {badge ? <ToneBadge text={badge} tone={tone} /> : null}
        </View>
      ) : null}
      {caption ? (
        <Text selectable style={styles.hint}>
          {caption}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/**
 * Where the figures came from, under every chart, figure and sourced table. Addresses are shown as
 * text; nothing here opens or loads one.
 */
export function Provenance({
  basis,
  sources,
  asOf,
}: {
  basis?: GenerativeBasis;
  sources?: ReadonlyArray<{ title: string; url?: string }>;
  asOf?: string;
}) {
  const tx = useGenerativeText();
  const lines: string[] = [];
  if (basis === "own-knowledge") lines.push(tx("basisRecalled"));
  else if (basis === "given") lines.push(tx("basisGiven"));
  if (sources?.length)
    lines.push(
      tx("basisRead", {
        sources: sources
          .map((source) => (source.url ? `${source.title} (${source.url})` : source.title))
          .join("; "),
        interpolation: { escapeValue: false },
      }),
    );
  if (asOf) lines.push(tx("asOf", { when: asOf, interpolation: { escapeValue: false } }));
  if (!lines.length) return null;
  return (
    <View testID="bot-generative-provenance">
      {lines.map((line) => (
        <Text
          key={line}
          selectable
          style={basis === "own-knowledge" ? styles.caution : styles.source}
        >
          {line}
        </Text>
      ))}
    </View>
  );
}

export const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    marginVertical: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base, flexShrink: 1 },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  figure: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, textAlign: "right" },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  source: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  caution: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  spread: { flexDirection: "row", justifyContent: "space-between", gap: theme.spacing[2] },
  stack: { gap: theme.spacing[1] },
  list: { gap: theme.spacing[2] },
  track: {
    height: theme.spacing[2],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface3,
    overflow: "hidden",
  },
  fill: { height: "100%", borderRadius: theme.borderRadius.full },
  swatch: { width: theme.spacing[3], height: theme.spacing[3], borderRadius: 2 },
  tile: {
    flexBasis: 140,
    flexGrow: 1,
    gap: theme.spacing[1],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  big: { color: theme.colors.foreground, fontSize: theme.fontSize.xl },
  badge: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  positive: { color: theme.colors.statusSuccess, borderColor: theme.colors.statusSuccess },
  cautionTone: { color: theme.colors.statusWarning, borderColor: theme.colors.statusWarning },
  negative: { color: theme.colors.statusDanger, borderColor: theme.colors.statusDanger },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  cell: { width: 140, paddingVertical: theme.spacing[1], paddingRight: theme.spacing[3] },
  heading: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  quote: {
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.borderAccent,
    paddingLeft: theme.spacing[3],
    gap: theme.spacing[1],
  },
}));
