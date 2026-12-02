import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  SquareDot,
  FileText,
  MessageSquareText,
  ShieldCheck,
  Square,
  CheckSquare,
} from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ScrollView } from "@/components/ui/scroll-view";
import { SearchField } from "@/components/ui/search-field";
import { Switch } from "@/components/ui/switch";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import type { BundleFormState, SessionBundleForm } from "./model";
import type { BundleConversation } from "./read";
import { filterConversations } from "./conversation-search";
import { reviewTranscript, type BundleReview, type ReviewEntry } from "./review";
import { SessionLinkPanel } from "./link-panel";
import {
  BundleError,
  BundleSummary,
  HandoffSummaryContent,
  RawBundleDisclosure,
} from "./review-parts";

const EXPORT_KINDS: { value: BundleFormState["exportKind"]; label: string }[] = [
  { value: "summary", label: "Handoff summary" },
  { value: "transcript", label: "Transcript reference" },
];

const ThemedRadio = withUnistyles(Square);
const ThemedRadioOn = withUnistyles(SquareDot);
const ThemedShield = withUnistyles(ShieldCheck);
const ThemedSquare = withUnistyles(Square);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const ThemedCheckSquare = withUnistyles(CheckSquare);
const ThemedSummary = withUnistyles(FileText);
const ThemedTranscript = withUnistyles(MessageSquareText);
const accentColor = (theme: Theme) => ({ color: theme.colors.accent });
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function ExportKindRow({
  value,
  label,
  state,
  model,
}: {
  value: BundleFormState["exportKind"];
  label: string;
  state: BundleFormState;
  model: SessionBundleForm;
}) {
  const { t } = useTranslation();
  const selected = state.exportKind === value;
  const select = useCallback(() => {
    if (!selected) model.setExportKind(value);
  }, [selected, model, value]);
  const accessibilityState = useMemo(() => ({ checked: selected }), [selected]);
  const KindIcon = value === "summary" ? ThemedSummary : ThemedTranscript;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      aria-checked={selected}
      onPress={select}
      style={selected ? selectedRowStyle : rowStyle}
      testID={`session-bundle-kind-${value}`}
    >
      <View>
        {selected ? (
          <ThemedRadioOn size={16} uniProps={accentColor} />
        ) : (
          <ThemedRadio size={16} uniProps={mutedColor} />
        )}
      </View>
      <KindIcon size={18} uniProps={mutedColor} />
      <View style={styles.grow}>
        <Text style={settingsStyles.rowTitle}>{label}</Text>
        <Text style={settingsStyles.rowHint}>
          {
            {
              link: t("sessionLinks.visibleMessages", {
                defaultValue: "Selected visible messages",
              }),
              summary: "Goals, decisions, work and next steps",
              transcript: "Selected messages and tool events",
            }[value]
          }
        </Text>
      </View>
    </Pressable>
  );
}

function rowStyle({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.row, (hovered || pressed) && styles.rowActive];
}

function selectedRowStyle(state: PressableStateCallbackType & { hovered?: boolean }) {
  return [...rowStyle(state), styles.rowSelected];
}

function ConversationRow({
  conversation,
  selected,
  disabled,
  onSelect,
}: {
  conversation: BundleConversation;
  selected: boolean;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const select = useCallback(() => onSelect(conversation.id), [onSelect, conversation.id]);
  const accessibilityState = useMemo(() => ({ checked: selected, disabled }), [selected, disabled]);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={accessibilityState}
      aria-checked={selected}
      accessibilityLabel={conversation.title}
      disabled={disabled}
      onPress={select}
      style={selected ? selectedRowStyle : rowStyle}
      testID={`session-bundle-conversation-${conversation.id}`}
    >
      <View style={styles.leadingIcon}>
        {selected ? (
          <ThemedRadioOn size={16} uniProps={accentColor} />
        ) : (
          <ThemedRadio size={16} uniProps={mutedColor} />
        )}
      </View>
      <Text style={[settingsStyles.rowTitle, styles.grow]}>{conversation.title}</Text>
    </Pressable>
  );
}

function EntryRow({
  entry,
  index,
  selected,
  disabled,
  onToggle,
}: {
  entry: ReviewEntry;
  index: number;
  selected: boolean;
  disabled: boolean;
  onToggle: (index: number) => void;
}) {
  const toggle = useCallback(() => onToggle(index), [onToggle, index]);
  const accessibilityState = useMemo(() => ({ checked: selected, disabled }), [selected, disabled]);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={accessibilityState}
      aria-checked={selected}
      accessibilityLabel={`${selected ? "Exclude" : "Include"} transcript entry ${index + 1}`}
      disabled={disabled}
      onPress={toggle}
      style={rowStyle}
      testID={`session-bundle-entry-${index}`}
    >
      <View style={styles.leadingIcon}>
        {selected ? (
          <ThemedCheckSquare size={16} uniProps={accentColor} />
        ) : (
          <ThemedSquare size={16} uniProps={mutedColor} />
        )}
      </View>
      <View style={styles.grow}>
        <View style={styles.entryHeading}>
          <Text
            style={[settingsStyles.rowTitle, styles.entryLabel, !selected && styles.excluded]}
            numberOfLines={1}
          >
            {entry.label}
          </Text>
          <Text style={styles.meta}>{entry.time}</Text>
        </View>
        <Text style={settingsStyles.rowHint} numberOfLines={2}>
          {entry.snippet || "No text"}
        </Text>
      </View>
    </Pressable>
  );
}

function ConversationSection({
  model,
  state,
  size,
}: {
  model: SessionBundleForm;
  state: BundleFormState;
  size: "sm" | "md";
}) {
  // Choosing the conversation that already has a preview keeps that preview and its selection.
  const select = useCallback(
    (id: string) => {
      if (id !== state.agentId || !state.bundle) model.setAgent(id);
    },
    [model, state.agentId, state.bundle],
  );
  const visible = useMemo(
    () => filterConversations(state.conversations, state.conversationQuery),
    [state.conversations, state.conversationQuery],
  );
  const loading = state.directory === "loading";
  const directoryError = state.errorSource === "directory" ? state.error : null;

  const trailing = useMemo(
    () => (
      <Button
        variant="ghost"
        size="sm"
        disabled={state.busy}
        onPress={model.loadConversations}
        testID="session-bundle-refresh"
      >
        Refresh
      </Button>
    ),
    [state.busy, model],
  );

  let body = (
    <ScrollView
      style={styles.conversationList}
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      testID="session-bundle-conversation-list"
    >
      <SettingsCard>
        {visible.length > 0 ? (
          visible.map((conversation) => (
            <ConversationRow
              key={conversation.id}
              conversation={conversation}
              selected={conversation.id === state.agentId}
              disabled={state.busy}
              onSelect={select}
            />
          ))
        ) : (
          <View style={styles.row} testID="session-bundle-conversation-empty">
            <Text style={[settingsStyles.rowHint, styles.flatHint]}>
              No conversations match this search
            </Text>
          </View>
        )}
      </SettingsCard>
    </ScrollView>
  );
  if (state.conversations.length === 0)
    body = (
      <SettingsCard>
        <View style={styles.row} testID="session-bundle-directory-status">
          {loading ? <ThemedLoadingSpinner size={14} uniProps={mutedColor} /> : null}
          <Text style={[settingsStyles.rowHint, styles.flatHint]}>
            {loading ? "Loading conversations..." : null}
            {!loading && state.directory === "loaded" ? "No conversations in this workspace" : null}
            {!loading && state.directory !== "loaded" ? "Conversations not loaded" : null}
          </Text>
        </View>
      </SettingsCard>
    );

  return (
    <SettingsSection title="Conversation to share" trailing={trailing}>
      <View style={styles.stack}>
        {state.conversations.length > 0 ? (
          <SearchField
            value={state.conversationQuery}
            onChangeText={model.setConversationQuery}
            placeholder="Search conversations"
            accessibilityLabel="Search conversations by name or agent id"
            clearAccessibilityLabel="Clear conversation search"
            size={size}
            style={styles.conversationSearch}
            testID="session-bundle-conversation-search"
            clearTestID="session-bundle-conversation-search-clear"
          />
        ) : null}
        {body}
        {state.nextConversationCursor ? (
          <Button
            variant="ghost"
            size={size}
            disabled={state.busy}
            onPress={model.loadMoreConversations}
            testID="session-bundle-load-more"
          >
            {loading ? "Loading..." : "Load more conversations"}
          </Button>
        ) : null}
        {directoryError ? (
          <BundleError
            error={directoryError}
            onRetry={model.retry}
            size={size}
            source="directory"
          />
        ) : null}
      </View>
    </SettingsSection>
  );
}

/**
 * Export is two steps. Choose picks the conversation and what to include; Review shows
 * exactly what will be copied. The sheet owns which step is shown and the footer owns
 * moving between them.
 */
export function ExportPanel({
  model,
  state,
  review,
  step,
  size,
}: {
  model: SessionBundleForm;
  state: BundleFormState;
  review: BundleReview | null;
  step: "choose" | "review";
  size: "sm" | "md";
}) {
  const { t } = useTranslation();
  const allSelected = state.bundle !== null && state.selected.length === state.entryRows.length;
  const selectAll = useCallback(() => model.setAllEntries(true), [model]);
  const clearAll = useCallback(() => model.setAllEntries(false), [model]);
  const fullReview = state.bundle ? state.entryRows : [];
  // Selection rows describe the host's full read so excluded entries stay visible.
  const allEntries = useMemo(
    () => (state.bundle ? reviewTranscript(state.bundle.transcript) : []),
    [state.bundle],
  );
  const selectionToggle = useMemo(
    () => (
      <Button
        variant="ghost"
        size="sm"
        disabled={state.busy || fullReview.length === 0}
        onPress={allSelected ? clearAll : selectAll}
        testID="session-bundle-select-all"
      >
        {allSelected ? "Clear all" : "Select all"}
      </Button>
    ),
    [state.busy, fullReview.length, allSelected, clearAll, selectAll],
  );
  const flowError =
    state.errorSource === "read" || state.errorSource === "summary" || state.errorSource === "copy"
      ? state.error
      : null;
  if (step === "choose" || !review || !state.preview)
    return (
      <>
        <SettingsSection title="What to share">
          <View style={styles.stack}>
            <SettingsCard>
              {[
                ...EXPORT_KINDS,
                ...(model.link.available
                  ? [
                      {
                        value: "link" as const,
                        label: t("sessionLinks.browserLink", { defaultValue: "Browser link" }),
                      },
                    ]
                  : []),
              ].map((option) => (
                <ExportKindRow key={option.value} {...option} state={state} model={model} />
              ))}
            </SettingsCard>
            <Text style={settingsStyles.rowHint}>
              {
                {
                  link: t("sessionLinks.chooseHint", {
                    defaultValue:
                      "Preview selected visible messages before creating a browser link. Nothing is uploaded during preview.",
                  }),
                  summary:
                    "Summarize the full available history: goals, requirements, decisions, work, checks, open issues and next steps. Uses a separate task with this conversation's provider and model; provider usage applies.",
                  transcript:
                    "Choose entries from the latest 100 messages and tool events. Long outputs may be omitted.",
                }[state.exportKind]
              }
            </Text>
          </View>
        </SettingsSection>
        {state.exportKind !== "link" ? (
          <SettingsSection title="Also include">
            <SettingsCard>
              <SettingsRow
                label="Uncommitted changes"
                hint={
                  state.exportKind === "summary"
                    ? "Include current workspace changes as context for the summary"
                    : "Changes in this workspace that are not committed yet. Redacted like the transcript"
                }
              >
                <Switch
                  value={state.includeDiff}
                  onValueChange={model.setIncludeDiff}
                  disabled={state.busy}
                  accessibilityLabel="Include uncommitted changes"
                />
              </SettingsRow>
            </SettingsCard>
          </SettingsSection>
        ) : null}
        {flowError ? (
          <BundleError
            error={flowError}
            onRetry={model.retry}
            size={size}
            source={state.errorSource}
          />
        ) : null}
        <ConversationSection model={model} state={state} size={size} />
      </>
    );
  return (
    <>
      <View style={styles.reviewHead}>
        <BundleSummary review={review} total={fullReview.length} />
        {/* Redaction is pattern detection; the person still reviews before sharing. */}
        <View style={styles.reviewNote}>
          <ThemedShield size={14} uniProps={mutedColor} />
          <Text style={styles.reviewNoteText} testID="session-bundle-review-note">
            Known secret patterns are redacted. Check for other sensitive information before
            sharing.
          </Text>
        </View>
      </View>
      {flowError ? (
        <BundleError
          error={flowError}
          onRetry={model.retry}
          size={size}
          source={state.errorSource}
        />
      ) : null}
      {review.handoff ? (
        <HandoffSummaryContent text={review.handoff} />
      ) : (
        <SettingsSection title="Choose what to share" trailing={selectionToggle}>
          <SettingsCard>
            {fullReview.length === 0 ? (
              <View style={styles.row}>
                <Text style={[settingsStyles.rowHint, styles.flatHint]}>
                  This conversation has no transcript entries
                </Text>
              </View>
            ) : (
              fullReview.map((row) => (
                <EntryRow
                  key={row.id}
                  entry={allEntries[row.index]}
                  index={row.index}
                  selected={state.selected.includes(row.index)}
                  disabled={state.busy}
                  onToggle={model.toggleEntry}
                />
              ))
            )}
          </SettingsCard>
        </SettingsSection>
      )}
      {state.exportKind === "link" ? (
        <SettingsSection
          title={t("sessionLinks.selectedPreview", { defaultValue: "Selected snapshot" })}
        >
          <SettingsCard testID="session-link-preview">
            {review.entries.map((entry, index) => (
              // The reviewed snapshot is immutable apart from the selection above.
              // oxlint-disable-next-line react/no-array-index-key
              <View key={index} style={styles.row}>
                <View style={styles.grow}>
                  <Text style={settingsStyles.rowTitle}>{entry.label}</Text>
                  <Text selectable style={styles.snapshotText}>
                    {entry.text}
                  </Text>
                </View>
              </View>
            ))}
          </SettingsCard>
        </SettingsSection>
      ) : null}
      <SettingsSection title="Advanced" flush>
        <RawBundleDisclosure raw={state.preview} title="Exact JSON to copy" />
      </SettingsSection>
      {state.exportKind === "link" ? (
        <SessionLinkPanel model={model.link} state={state.link} size={size} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  snapshotText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content,
    lineHeight: theme.fontSize.content * 1.5,
  },
  stack: { gap: theme.spacing[3] },
  // A bounded list keeps the choice sections in view as the directory grows.
  conversationList: { maxHeight: 280, minHeight: 0, flexGrow: 0 },
  conversationSearch: { maxWidth: "100%" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[4],
    paddingHorizontal: theme.spacing[4],
    minHeight: 48,
  },
  rowActive: { backgroundColor: theme.colors.surface2 },
  rowSelected: { backgroundColor: theme.colors.accentTint },
  grow: { flex: 1, minWidth: 0 },
  // Optical: centers the 16px icon on the first line of the 14px title.
  leadingIcon: { alignSelf: "flex-start", paddingTop: 2 },
  entryHeading: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  entryLabel: { fontWeight: theme.fontWeight.medium },
  excluded: { color: theme.colors.foregroundMuted },
  flatHint: { marginTop: 0 },
  reviewHead: { gap: theme.spacing[3], marginBottom: theme.spacing[6] },
  // Sits on the card's content rail.
  reviewNote: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
  },
  reviewNoteText: {
    flex: 1,
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
