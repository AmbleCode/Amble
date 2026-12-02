import { useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { MessageSquareText } from "lucide-react-native";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ScrollableCodeSurface } from "@/components/ui/scrollable-code-surface";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { describeBundleError, type BundleReview } from "./review";

const ThemedConversation = withUnistyles(MessageSquareText);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

type TileTone = "default" | "warning";

function entryTileLabel(review: BundleReview, total?: number): string {
  if (review.handoff) return "Handoff summary";
  return review.entries.length === 1 && total === undefined
    ? "Transcript entry"
    : "Transcript entries";
}

function Tile({
  label,
  value,
  tone = "default",
  testID,
}: {
  label: string;
  value: string;
  tone?: TileTone;
  testID?: string;
}) {
  return (
    <View style={[styles.tile, tone === "warning" && styles.tileWarning]}>
      <Text
        style={[styles.tileValue, tone === "warning" && styles.tileValueWarning]}
        testID={testID}
      >
        {value}
      </Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

/** What the reviewed payload contains, in the order a reviewer checks it. */
export function BundleSummary({
  review,
  total,
  showExportedAt,
}: {
  review: BundleReview;
  /** Entries the host returned, when the transcript is a selection from them. */
  total?: number;
  showExportedAt?: boolean;
}) {
  const entries =
    total === undefined ? String(review.entries.length) : `${review.entries.length} of ${total}`;
  let changes = "None";
  if (review.changedFiles) changes = plural(review.changedFiles.length, "file");
  else if (review.diffIncluded) changes = "Included";
  const meta = [review.source, showExportedAt ? `Exported ${review.exportedAt}` : ""]
    .filter(Boolean)
    .join(" · ");
  // Qualifications sit under the numbers they qualify instead of inside each tile.
  const notes = [
    review.partial && !review.handoff
      ? "Partial transcript. Older entries, unselected entries and images are not included."
      : null,
    review.partial ? review.selectionDescription : null,
    review.evidence.length
      ? "Command results are reported by the provider, not independently verified."
      : null,
  ].filter((note): note is string => note !== null);
  return (
    <View style={settingsStyles.card} testID="session-bundle-summary">
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <ThemedConversation size={ICON_SIZE.lg} uniProps={mutedColor} />
        </View>
        <View style={styles.grow}>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {review.title}
          </Text>
          {meta ? <Text style={settingsStyles.rowHint}>{meta}</Text> : null}
        </View>
      </View>
      <View style={styles.tiles}>
        <Tile
          label={entryTileLabel(review, total)}
          value={review.handoff ? "Ready to review" : entries}
          testID="session-bundle-summary-entries"
        />
        {!review.handoff ? (
          <Tile
            label="Command results"
            value={review.evidence.length ? String(review.evidence.length) : "None"}
          />
        ) : null}
        {!review.handoff ? (
          <Tile
            label="Uncommitted changes"
            value={review.diffIncluded ? changes : "Not included"}
          />
        ) : null}
        <Tile
          label="Redacted values"
          value={review.redactions ? String(review.redactions) : "None found"}
          tone={review.redactions ? "warning" : "default"}
        />
      </View>
      {notes.length ? (
        <View style={styles.notes}>
          {notes.map((note) => (
            <Text key={note} style={styles.note}>
              {note}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Plain selectable text keeps the reference inert, including provider-produced Markdown. */
export function HandoffSummaryContent({ text }: { text: string }) {
  const sections = text.split(/(?=^## )/m).filter(Boolean);
  return (
    <SettingsSection title="Handoff summary">
      <SettingsCard testID="session-handoff-content">
        {sections.map((section, index) => {
          const match = /^## ([^\n]+)\n+([\s\S]*)$/.exec(section);
          return (
            // This immutable reference has no editable or reordering state.
            // oxlint-disable-next-line react/no-array-index-key
            <View key={index} style={styles.handoffSection}>
              {match ? <Text style={styles.handoffHeading}>{match[1]}</Text> : null}
              <Text selectable style={styles.handoffText}>
                {match?.[2] ?? section}
              </Text>
            </View>
          );
        })}
      </SettingsCard>
    </SettingsSection>
  );
}

/** The complete payload, exactly as copied or opened. Advanced detail, closed by default. */
export function RawBundleDisclosure({ raw, title }: { raw: string; title: string }) {
  return (
    <SettingsDisclosureRow
      title={title}
      description="Exact redacted JSON, for checking or copying by hand"
      testID="session-bundle-raw"
    >
      <ScrollableCodeSurface
        maxHeight={360}
        tone="surface0"
        testID="session-bundle-preview"
        accessibilityLabel="Exact session handoff JSON"
      >
        {raw}
      </ScrollableCodeSurface>
    </SettingsDisclosureRow>
  );
}

export function BundleError({
  error,
  onRetry,
  size,
  source,
}: {
  error: string;
  source?: "directory" | "read" | "summary" | "copy" | "import" | null;
  onRetry?: () => void;
  size: "sm" | "md";
}) {
  const { code, title, description } = describeBundleError(error, source);
  const body = useMemo(
    () => (
      <View style={styles.errorBody}>
        <Text style={settingsStyles.rowHint}>{description}</Text>
        <Text style={styles.code} selectable>
          {code}
        </Text>
      </View>
    ),
    [code, description],
  );
  return (
    <Alert
      variant="error"
      size={size}
      title={title}
      description={body}
      testID="session-bundle-error"
    >
      {onRetry ? (
        <Button variant="outline" size="sm" onPress={onRetry}>
          Try again
        </Button>
      ) : null}
    </Alert>
  );
}

const styles = StyleSheet.create((theme) => ({
  grow: { flex: 1, minWidth: 0 },
  handoffSection: { gap: theme.spacing[2], padding: theme.spacing[4] },
  handoffHeading: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  handoffText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content,
    lineHeight: theme.fontSize.content * 1.5,
  },
  hero: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  heroIcon: {
    width: 36,
    height: 36,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  tiles: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  // Two per row on a phone, four across in a desktop dialog.
  tile: {
    flexGrow: 1,
    flexBasis: 104,
    minWidth: 0,
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
  },
  tileWarning: { backgroundColor: theme.colors.statusWarningTint },
  tileValue: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  tileValueWarning: { color: theme.colors.statusWarning },
  tileLabel: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  notes: {
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  note: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  errorBody: { gap: theme.spacing[1] },
  code: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
}));
