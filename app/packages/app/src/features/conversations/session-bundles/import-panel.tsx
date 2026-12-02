import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Alert } from "@/components/ui/alert";
import { FormTextInput } from "@/components/ui/form-field";
import { ScrollableCodeSurface } from "@/components/ui/scrollable-code-surface";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import { SESSION_BUNDLE_MAX_BYTES } from "./format";
import type { BundleFormState, SessionBundleForm } from "./model";
import type { BundleReview } from "./review";
import {
  BundleError,
  BundleSummary,
  HandoffSummaryContent,
  RawBundleDisclosure,
} from "./review-parts";

/** The opened reference: every entry's full redacted text, readable and selectable. */
function ReferenceDetail({ review }: { review: BundleReview }) {
  return (
    <>
      <SettingsSection title="Transcript">
        <SettingsCard testID="session-bundle-transcript">
          {review.entries.length === 0 ? (
            <View style={styles.entry}>
              <Text style={settingsStyles.rowHint}>No transcript entries</Text>
            </View>
          ) : (
            review.entries.map((entry, index) => (
              // Entries are an immutable ordered list for this opened reference.
              // oxlint-disable-next-line react/no-array-index-key
              <View key={index} style={styles.entry}>
                <View style={styles.entryHeading}>
                  <Text style={styles.entryLabel}>{entry.label}</Text>
                  <Text style={styles.meta}>{entry.time}</Text>
                </View>
                {entry.structured ? (
                  <>
                    <Text selectable style={styles.command}>
                      {entry.snippet}
                    </Text>
                    <ScrollableCodeSurface
                      maxHeight={220}
                      tone="surface0"
                      accessibilityLabel={`${entry.label} event`}
                    >
                      {entry.structured}
                    </ScrollableCodeSurface>
                  </>
                ) : (
                  <Text selectable style={styles.entryText}>
                    {entry.text || "No text"}
                  </Text>
                )}
              </View>
            ))
          )}
        </SettingsCard>
      </SettingsSection>
      {review.evidence.length ? (
        <SettingsSection title="Command results reported by the provider">
          <SettingsCard>
            {review.evidence.map((item, index) => (
              // oxlint-disable-next-line react/no-array-index-key
              <View key={index} style={styles.entry}>
                <Text selectable style={styles.command}>
                  {item.command}
                </Text>
                <Text style={styles.meta}>
                  {item.exitCode === null ? item.status : `${item.status} · exit ${item.exitCode}`}
                </Text>
              </View>
            ))}
          </SettingsCard>
        </SettingsSection>
      ) : null}
      {review.changedFiles?.length ? (
        <SettingsSection title="Uncommitted changes">
          <SettingsCard>
            {review.changedFiles.map((path, index) => (
              // oxlint-disable-next-line react/no-array-index-key
              <View key={index} style={styles.entry}>
                <Text selectable style={styles.command}>
                  {path}
                </Text>
              </View>
            ))}
          </SettingsCard>
        </SettingsSection>
      ) : null}
    </>
  );
}

export function ImportPanel({
  model,
  state,
  review,
  size,
}: {
  model: SessionBundleForm;
  state: BundleFormState;
  review: BundleReview | null;
  size: "sm" | "md";
}) {
  if (state.imported && review && state.preview)
    return (
      <>
        <View style={styles.notice} testID="session-bundle-imported">
          <Alert
            variant="info"
            size={size}
            title="Read-only reference"
            description="Available until you close this sheet. Nothing here runs commands, applies changes or resumes a provider."
          />
        </View>
        <View style={styles.summary}>
          <BundleSummary review={review} showExportedAt />
        </View>
        {review.handoff ? <HandoffSummaryContent text={review.handoff} /> : null}
        {!review.handoff ||
        review.entries.length > 1 ||
        review.evidence.length > 0 ||
        review.diffIncluded ? (
          <ReferenceDetail review={review} />
        ) : null}
        <SettingsSection title="Advanced" flush>
          <RawBundleDisclosure raw={state.preview} title="Reference JSON" />
        </SettingsSection>
      </>
    );
  if (review && state.preview)
    return (
      <>
        <View style={styles.summary}>
          <BundleSummary review={review} showExportedAt />
        </View>
        {review.handoff ? <HandoffSummaryContent text={review.handoff} /> : null}
        <SettingsSection title="Advanced" flush>
          <RawBundleDisclosure raw={state.preview} title="Reference JSON" />
        </SettingsSection>
      </>
    );
  return (
    <SettingsSection title="Paste the handoff you received">
      <View style={styles.stack}>
        <FormTextInput
          size={size}
          multiline
          numberOfLines={10}
          autoCapitalize="none"
          autoCorrect={false}
          initialValue={state.raw}
          onChangeText={model.setRaw}
          maxLength={SESSION_BUNDLE_MAX_BYTES + 1}
          accessibilityLabel="Session bundle JSON"
          placeholder="Paste the JSON someone copied with Session handoff Export"
          testID="session-bundle-input"
          style={styles.input}
        />
        {state.error && state.errorSource === "import" ? (
          <BundleError error={state.error} size={size} />
        ) : null}
      </View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  notice: { marginBottom: theme.spacing[6] },
  summary: { marginBottom: theme.spacing[6] },
  input: {
    minHeight: 180,
    // Soft-wrap pasted JSON instead of scrolling a long line out of sight.
    width: "100%",
    fontSize: theme.fontSize.code,
    fontFamily: theme.fontFamily.mono,
  },
  entry: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  entryHeading: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  entryLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  entryText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content,
    lineHeight: theme.fontSize.content * 1.5,
  },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  command: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
}));
