// Amble presentation of Paseito's Apache-2.0 suggestion/progress additions.
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  currentReviewProgress,
  getSuggestionStatus,
  MAX_REPLACEMENT_LENGTH,
  type StructuredReviewSnapshot,
  type ReplacementSuggestion,
  type ReviewProgressRecord,
} from "../index";

interface SuggestionComment {
  id: string;
  filePath: string;
  body: string;
  suggestion?: ReplacementSuggestion;
}
interface SuggestionEditor {
  commentId: string | null;
  body: string;
  suggestion?: { artifact: ReplacementSuggestion; endLineInput: string; rangeValid: boolean };
}

function suggestionState(
  editor: SuggestionEditor | null,
  snapshot: StructuredReviewSnapshot | null,
) {
  const suggestion = editor?.suggestion;
  const artifact = suggestion?.artifact;
  const rangeValid = suggestion?.rangeValid ?? false;
  const status = artifact ? getSuggestionStatus(artifact, snapshot) : "current";
  const tooLong = artifact ? artifact.replacement.length > MAX_REPLACEMENT_LENGTH : false;
  const canSave =
    Boolean(suggestion) &&
    rangeValid &&
    !tooLong &&
    (Boolean(editor?.commentId) || status === "current");
  return {
    suggestion,
    artifact,
    rangeValid,
    endLineInput: suggestion?.endLineInput ?? "",
    status,
    tooLong,
    canSave,
  };
}

export function ReplacementSuggestionSheet({
  editor,
  snapshot,
  onChangeBody,
  onChangeReplacement,
  onChangeEndLine,
  onSave,
  onCancel,
  enabled,
  unavailableReason = "unavailable",
}: {
  editor: SuggestionEditor | null;
  snapshot: StructuredReviewSnapshot | null;
  onChangeBody: (value: string) => void;
  onChangeReplacement: (value: string) => void;
  onChangeEndLine: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
  enabled: boolean;
  unavailableReason?: "unavailable" | "filtered" | "partial";
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const { suggestion, artifact, rangeValid, endLineInput, status, tooLong, canSave } =
    suggestionState(editor, snapshot);
  const size = compact ? "md" : "sm";
  const footer = useMemo(
    () => (
      <View style={styles.actions}>
        <Button size={size} variant="secondary" onPress={onCancel}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          size={size}
          variant="default"
          onPress={onSave}
          disabled={!canSave}
          testID="replacement-suggestion-save"
        >
          {t("workspaceChrome.review.structured.save")}
        </Button>
      </View>
    ),
    [size, onCancel, onSave, canSave, t],
  );
  if (!enabled || !suggestion || !artifact || !editor) return null;
  return (
    <AdaptiveModalSheet
      visible
      onClose={onCancel}
      testID="replacement-suggestion-sheet"
      header={{
        title: t("workspaceChrome.review.structured.suggest"),
        subtitle: (
          <Text style={styles.note}>
            {artifact.filePath}:{artifact.startLine}-{artifact.endLine}
          </Text>
        ),
      }}
      snapPoints={SUGGESTION_SNAP_POINTS}
      footer={footer}
    >
      <View style={styles.form}>
        <Text style={styles.note} testID="replacement-suggestion-status">
          {t(`workspaceChrome.review.structured.${status}`)}
        </Text>
        {status !== "current" ? (
          <Text style={styles.note}>
            {t(
              status === "stale"
                ? "workspaceChrome.review.structured.staleHint"
                : `workspaceChrome.review.structured.${unavailableReason}Hint`,
            )}
          </Text>
        ) : null}
        <Text style={styles.label}>{t("workspaceChrome.review.structured.original")}</Text>
        <Text selectable style={styles.code} testID="replacement-suggestion-original">
          {artifact.originalLines.join("\n")}
        </Text>
        <Text style={styles.label}>{t("workspaceChrome.review.structured.endLine")}</Text>
        <FormTextInput
          size={size}
          initialValue={endLineInput}
          onChangeText={onChangeEndLine}
          accessibilityLabel={t("workspaceChrome.review.structured.endLine")}
          testID="replacement-suggestion-end-line"
        />
        <Text style={styles.note}>{t("workspaceChrome.review.structured.rangeHint")}</Text>
        {!rangeValid ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t("workspaceChrome.review.structured.invalidRange")}
          </Text>
        ) : null}
        <Text style={styles.label}>{t("workspaceChrome.review.structured.replacement")}</Text>
        <FormTextInput
          size={size}
          initialValue={artifact.replacement}
          onChangeText={onChangeReplacement}
          multiline
          accessibilityLabel={t("workspaceChrome.review.structured.replacement")}
          style={styles.input}
          testID="replacement-suggestion-code"
        />
        {tooLong ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {t("workspaceChrome.review.structured.tooLong")}
          </Text>
        ) : null}
        <Text style={styles.label}>{t("workspaceChrome.review.structured.note")}</Text>
        <FormTextInput
          size={size}
          initialValue={editor.body}
          onChangeText={onChangeBody}
          multiline
          accessibilityLabel={t("workspaceChrome.review.structured.note")}
          testID="replacement-suggestion-note"
        />
        <Text style={styles.note}>{t("workspaceChrome.review.structured.artifactHint")}</Text>
      </View>
    </AdaptiveModalSheet>
  );
}

export function StructuredReviewProgress<T extends SuggestionComment>({
  snapshot,
  records = {},
  comments,
  onMark,
  onEdit,
  onDelete,
  enabled,
  unavailableReason = "unavailable",
}: {
  snapshot: StructuredReviewSnapshot | null;
  records?: Readonly<Record<string, ReviewProgressRecord>>;
  comments: readonly T[];
  onMark: (path: string, reviewed: boolean) => void;
  onEdit: (comment: T) => void;
  onDelete: (id: string) => void;
  enabled: boolean;
  unavailableReason?: "unavailable" | "filtered" | "partial";
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  if (!enabled) return null;
  const progress = currentReviewProgress(snapshot, records);
  const suggestions = comments.filter((comment) => comment.suggestion);
  const staleCount = suggestions.filter(
    (comment) => getSuggestionStatus(comment.suggestion!, snapshot) !== "current",
  ).length;
  return (
    <View style={styles.summary}>
      <Button
        size={size}
        variant="ghost"
        onPress={() => setOpen(true)}
        testID="structured-review-open"
        accessibilityLabel={t("workspaceChrome.review.structured.open")}
      >
        {snapshot
          ? t("workspaceChrome.review.structured.summary", progress)
          : t("workspaceChrome.review.structured.open")}
      </Button>
      {staleCount > 0 ? (
        <Text style={styles.note} testID="structured-review-stale-count">
          {t("workspaceChrome.review.structured.staleCount", { count: staleCount })}
        </Text>
      ) : null}
      {open ? (
        <AdaptiveModalSheet
          visible
          onClose={() => setOpen(false)}
          header={{ title: t("workspaceChrome.review.structured.title") }}
          snapPoints={PROGRESS_SNAP_POINTS}
          testID="structured-review-progress-sheet"
        >
          <View style={styles.form}>
            <Text style={styles.note}>
              {t(
                snapshot
                  ? "workspaceChrome.review.structured.progressHint"
                  : `workspaceChrome.review.structured.${unavailableReason}Hint`,
              )}
            </Text>
            {snapshot?.files.map((file) => (
              <View key={file.path} style={styles.fileRow}>
                <Text selectable style={styles.path}>
                  {file.path}
                </Text>
                <Button
                  size={size}
                  variant="outline"
                  disabled={!file.contentRevision || Boolean(file.status && file.status !== "ok")}
                  accessibilityLabel={`${t(progress.paths.has(file.path) ? "workspaceChrome.review.structured.reviewed" : "workspaceChrome.review.structured.mark")} ${file.path}`}
                  testID={`structured-review-mark-${file.path}`}
                  onPress={() => onMark(file.path, !progress.paths.has(file.path))}
                >
                  {t(
                    progress.paths.has(file.path)
                      ? "workspaceChrome.review.structured.reviewed"
                      : "workspaceChrome.review.structured.mark",
                  )}
                </Button>
              </View>
            ))}
            {snapshot && progress.total === 0 ? (
              <Text style={styles.note}>{t("workspaceChrome.review.structured.empty")}</Text>
            ) : null}
            {suggestions.map((comment) => (
              <View key={comment.id} style={styles.suggestion}>
                <Text selectable style={styles.path}>
                  {comment.filePath}:{comment.suggestion!.startLine}-{comment.suggestion!.endLine}
                </Text>
                <Text style={styles.note}>
                  {t(
                    `workspaceChrome.review.structured.${getSuggestionStatus(comment.suggestion!, snapshot)}`,
                  )}
                </Text>
                <Text selectable style={styles.code}>
                  {comment.suggestion!.replacement}
                </Text>
                <View style={styles.actions}>
                  <Button
                    size={size}
                    variant="ghost"
                    onPress={() => {
                      setOpen(false);
                      onEdit(comment);
                    }}
                    accessibilityLabel={t("workspaceChrome.review.structured.edit")}
                  >
                    {t("review.comment.edit")}
                  </Button>
                  <Button
                    size={size}
                    variant="ghost"
                    onPress={() => onDelete(comment.id)}
                    accessibilityLabel={t("review.comment.delete")}
                  >
                    {t("review.comment.delete")}
                  </Button>
                </View>
              </View>
            ))}
          </View>
        </AdaptiveModalSheet>
      ) : null}
    </View>
  );
}

const SUGGESTION_SNAP_POINTS = ["90%"];
const PROGRESS_SNAP_POINTS = ["80%", "95%"];
const styles = StyleSheet.create((theme) => ({
  summary: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    paddingHorizontal: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  form: { gap: theme.spacing[3] },
  label: { fontSize: theme.fontSize.base, color: theme.colors.foreground, fontWeight: "500" },
  note: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted, flexShrink: 1 },
  code: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
  },
  error: { fontSize: theme.fontSize.sm, color: theme.colors.destructive },
  path: { fontSize: theme.fontSize.sm, color: theme.colors.foreground, flex: 1, flexShrink: 1 },
  input: { minHeight: 120, textAlignVertical: "top", fontFamily: theme.fontFamily.mono },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    justifyContent: "flex-end",
  },
  fileRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  suggestion: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
    gap: theme.spacing[2],
  },
}));
