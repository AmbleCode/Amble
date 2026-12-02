/* eslint-disable react-perf/jsx-no-new-function-as-prop -- A review list creates one handler per step. */
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { SongTeachDraft } from "@getpaseo/protocol/song-live-browser";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { describeStepText, reviewSteps, stepsToText, type ReviewStep } from "./model";

/**
 * The Owner-only review screen for one recorded lesson (ADR-0162 decisions 9 and 10). The Owner edits
 * a title, writes narration beside any step, deletes a step, or deletes the whole lesson. Nothing is
 * staged or sent from here: `onPublish` hands the reviewed text to the existing Teach this Bot
 * workflow, which prepares an unsent request in the Owner's composer. A recorded step is never
 * pre-approved and this screen has no replay control.
 */
export function TeachLessonReview({
  draft,
  onPublish,
  onDelete,
  onClose,
  notify,
}: {
  draft: Pick<SongTeachDraft, "id" | "title" | "steps" | "truncated">;
  onPublish(input: { title: string; text: string }): Promise<void>;
  onDelete?(): Promise<void>;
  onClose(): void;
  notify(message: string): void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(draft.title);
  const [steps, setSteps] = useState<ReviewStep[]>(() => reviewSteps(draft.steps));
  const [busy, setBusy] = useState(false);
  const text = useMemo(() => stepsToText(steps, draft.truncated), [steps, draft.truncated]);
  const setNarration = useCallback((index: number, narration: string) => {
    setSteps((current) =>
      current.map((entry, at) => (at === index ? { ...entry, narration } : entry)),
    );
  }, []);
  const deleteStep = useCallback((index: number) => {
    setSteps((current) => current.filter((_, at) => at !== index));
  }, []);
  const publish = useCallback(async () => {
    if (!text.text.trim() || busy) return;
    setBusy(true);
    try {
      await onPublish({ title: title.trim(), text: text.text });
      notify(
        t("botsTeach.reviewPrepared", {
          defaultValue:
            "The reviewed lesson is in your unsent composer as a skill request. Read it and send it. The Bot proposes; nothing is published until you approve it.",
        }),
      );
    } catch (error) {
      const code =
        error instanceof Error && /^SONG_[A-Z_]+$/.test(error.message)
          ? error.message
          : "SONG_KNOWLEDGE_UNAVAILABLE";
      notify(
        t("botsTeach.reviewFailed", {
          defaultValue: "Could not prepare the request. ({{code}})",
          code,
        }),
      );
    } finally {
      setBusy(false);
    }
  }, [busy, notify, onPublish, t, text.text, title]);
  const remove = useCallback(async () => {
    if (!onDelete || busy) return;
    setBusy(true);
    try {
      await onDelete();
      onClose();
    } catch (error) {
      const code =
        error instanceof Error && /^SONG_[A-Z_]+$/.test(error.message)
          ? error.message
          : "SONG_TEACH_DELETE_FAILED";
      notify(
        t("botsTeach.reviewDeleteFailed", {
          defaultValue: "Could not delete the lesson. ({{code}})",
          code,
        }),
      );
    } finally {
      setBusy(false);
    }
  }, [busy, notify, onClose, onDelete, t]);
  return (
    <View style={styles.box} testID="teach-review">
      <Field label={t("botsTeach.reviewTitle", { defaultValue: "Lesson name" })}>
        <FormTextInput
          accessibilityLabel={t("botsTeach.reviewTitle", { defaultValue: "Lesson name" })}
          initialValue={title}
          onChangeText={setTitle}
          maxLength={160}
          testID="teach-review-title"
        />
      </Field>
      <Text style={styles.muted}>
        {t("botsTeach.reviewHint", {
          defaultValue:
            "Edit the steps you recorded, add a note beside any step, or delete one. Typed and chosen values are shown only as placeholders named after the field. A step is a description for the Bot, not an approved action.",
        })}
      </Text>
      {steps.length === 0 ? (
        <Text style={styles.muted} testID="teach-review-empty">
          {t("botsTeach.reviewEmpty", {
            defaultValue:
              "Every step was deleted. Delete the lesson or close it to keep the draft.",
          })}
        </Text>
      ) : (
        steps.map((entry, index) => (
          <View key={entry.key ?? entry.step.kind} style={styles.step} testID="teach-review-step">
            <Text style={styles.stepNumber}>
              {t("botsTeach.reviewStep", { defaultValue: "Step {{count}}", count: index + 1 })}
            </Text>
            <Text style={styles.stepText}>{describeStepText(entry.step)}</Text>
            {!!entry.step.selectors?.length && (
              <Text style={styles.selector} testID="teach-review-selector">
                {entry.step.selectors
                  .slice(0, 2)
                  .map((selector) => selector.selector)
                  .join("  ·  ")}
              </Text>
            )}
            <FormTextInput
              accessibilityLabel={t("botsTeach.reviewNote", {
                defaultValue: "Note for step {{count}}",
                count: index + 1,
              })}
              initialValue={entry.narration}
              onChangeText={(value) => setNarration(index, value)}
              maxLength={200}
              placeholder={t("botsTeach.reviewNotePlaceholder", {
                defaultValue: "Why this step matters (optional)",
              })}
              testID="teach-review-narration"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onPress={() => deleteStep(index)}
              testID="teach-review-delete-step"
            >
              {t("botsTeach.reviewDeleteStep", { defaultValue: "Delete step" })}
            </Button>
          </View>
        ))
      )}
      {text.cut && (
        <Text style={styles.muted}>
          {t("botsTeach.reviewCut", {
            defaultValue:
              "This lesson was cut at the recorder's limit. The text also stops at the teaching limit.",
          })}
        </Text>
      )}
      <View style={styles.row}>
        <Button
          disabled={busy || !text.text.trim()}
          onPress={() => void publish()}
          testID="teach-review-publish"
        >
          {t("botsTeach.reviewPublish", { defaultValue: "Prepare skill request" })}
        </Button>
        <Button variant="outline" disabled={busy} onPress={onClose} testID="teach-review-close">
          {t("botsTeach.reviewClose", { defaultValue: "Close review" })}
        </Button>
        {onDelete && (
          <Button
            variant="outline"
            disabled={busy}
            onPress={() => void remove()}
            testID="teach-review-delete"
          >
            {t("botsTeach.reviewDelete", { defaultValue: "Delete lesson" })}
          </Button>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  box: { width: "100%", gap: theme.spacing[3] },
  step: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  stepNumber: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  stepText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  selector: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
}));
