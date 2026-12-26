// Amble presentation of Paseito's Apache-2.0 suggestion/progress additions.
import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  getSuggestionStatus,
  MAX_REPLACEMENT_LENGTH,
  type StructuredReviewSnapshot,
  type ReplacementSuggestion,
} from "../index";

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

const SUGGESTION_SNAP_POINTS = ["90%"];
const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[3] },
  label: { fontSize: theme.fontSize.base, color: theme.colors.foreground, fontWeight: "500" },
  note: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted, flexShrink: 1 },
  code: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
  },
  error: { fontSize: theme.fontSize.sm, color: theme.colors.destructive },
  input: { minHeight: 120, textAlignVertical: "top", fontFamily: theme.fontFamily.mono },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    justifyContent: "flex-end",
  },
}));
