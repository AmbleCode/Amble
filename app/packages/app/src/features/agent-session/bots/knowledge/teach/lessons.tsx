import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { SongTeachDraft, SongTeachDraftSummary } from "@getpaseo/protocol/song-live-browser";
import { Button } from "@/components/ui/button";
import { styles } from "../styles";
import { TeachLessonReview, useRecordedSteps } from "../../teach-recorder";
import { prepareTeachRequest } from "./model";

/** Owner-only durable lessons on the host (ADR-0162). Bound to one host and one Bot by the panel. */
export interface TeachLessonPort {
  list(): Promise<SongTeachDraftSummary[]>;
  get(draftId: string): Promise<SongTeachDraft>;
  delete(draftId: string): Promise<void>;
}

/**
 * The recorded-lesson part of "Teach this Bot" (ADR-0162). The list is Owner-only and host-owned; the
 * review edits steps and narration, and "Prepare skill request" hands the text to the existing Stage 8
 * slice 1 composer path. Nothing here sends, approves or publishes. It renders nothing when the host
 * offers no drafts and no lesson is waiting in memory.
 */
export function TeachLessons({
  dotId,
  teach,
  addContext,
  disabled,
  notify,
}: {
  dotId?: string;
  teach?: TeachLessonPort;
  addContext?: (text: string) => Promise<void>;
  disabled: boolean;
  notify(message: string): void;
}) {
  const { t } = useTranslation();
  const recorded = useRecordedSteps(dotId ?? "");
  const [drafts, setDrafts] = useState<SongTeachDraftSummary[] | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [reviewDraft, setReviewDraft] = useState<SongTeachDraft | null>(null);
  const refreshDrafts = useCallback(async () => {
    if (!teach) return;
    try {
      setDrafts(await teach.list());
      setDraftError(null);
    } catch (error) {
      setDraftError(
        error instanceof Error && /^SONG_[A-Z_]+$/.test(error.message)
          ? error.message
          : "SONG_TEACH_STORAGE_UNAVAILABLE",
      );
    }
  }, [teach]);
  useEffect(() => {
    void refreshDrafts();
  }, [refreshDrafts]);
  const memoryDraft = useMemo<SongTeachDraft | null>(() => {
    if (!recorded || !dotId) return null;
    return {
      id: recorded.draftId ?? `memory-${dotId}`,
      botId: dotId,
      createdAt: 0,
      updatedAt: 0,
      expiresAt: 0,
      title: recorded.steps.find((step) => step.kind === "navigate")?.name || "Recorded lesson",
      truncated: recorded.cut,
      reason: "stopped",
      steps: recorded.steps,
    };
  }, [dotId, recorded]);
  const openDraft = useCallback(
    async (draftId: string) => {
      if (!teach) return;
      try {
        setReviewDraft(await teach.get(draftId));
        setDraftError(null);
      } catch (error) {
        setDraftError(
          error instanceof Error && /^SONG_[A-Z_]+$/.test(error.message)
            ? error.message
            : "SONG_TEACH_DRAFT_NOT_FOUND",
        );
      }
    },
    [teach],
  );
  const openMemory = useCallback(() => {
    if (memoryDraft) setReviewDraft(memoryDraft);
  }, [memoryDraft]);
  const deleteDraft = useCallback(
    async (draftId: string) => {
      if (!teach) return;
      try {
        await teach.delete(draftId);
      } catch (error) {
        const code =
          error instanceof Error && /^SONG_[A-Z_]+$/.test(error.message)
            ? error.message
            : "SONG_TEACH_DELETE_FAILED";
        setDraftError(code);
        notify(
          t("botsTeach.lessonDeleteFailed", {
            defaultValue: "Could not delete the recorded lesson. ({{code}})",
            code,
          }),
        );
        return;
      }
      if (reviewDraft?.id === draftId) setReviewDraft(null);
      await refreshDrafts();
      notify(
        t("botsTeach.lessonDeleted", {
          defaultValue: "Recorded lesson deleted from this computer.",
        }),
      );
    },
    [notify, refreshDrafts, reviewDraft?.id, t, teach],
  );
  const deleteReviewed = useCallback(async () => {
    if (reviewDraft) await deleteDraft(reviewDraft.id);
  }, [deleteDraft, reviewDraft]);
  const closeReview = useCallback(() => setReviewDraft(null), []);
  const publishReviewed = useCallback(
    async ({ title, text }: { title: string; text: string }) => {
      if (!addContext) throw new Error("SONG_KNOWLEDGE_UNAVAILABLE");
      await addContext(
        prepareTeachRequest({
          mode: "steps",
          want: "skill",
          title: title || "Recorded lesson",
          text,
        }),
      );
    },
    [addContext],
  );
  if (reviewDraft)
    return (
      <TeachLessonReview
        draft={reviewDraft}
        onPublish={publishReviewed}
        onDelete={teach ? deleteReviewed : undefined}
        onClose={closeReview}
        notify={notify}
      />
    );
  if (!teach && !recorded) return null;
  return (
    <>
      {recorded && (
        <View style={styles.row}>
          <Button
            variant="outline"
            disabled={disabled}
            onPress={openMemory}
            testID="teach-recorded-review"
          >
            {t("botsTeach.recReview", { defaultValue: "Review the lesson just recorded" })}
          </Button>
        </View>
      )}
      {teach && (
        <>
          <Text style={styles.muted} testID="teach-lessons-hint">
            {t("botsTeach.lessonsHint", {
              defaultValue:
                "Recorded lessons stay on this computer, readable only by you. Open one to edit its steps and narration, or delete it. A lesson is deleted 30 days after you last open it.",
            })}
          </Text>
          {draftError && (
            <Text accessibilityRole="alert" style={styles.error} testID="teach-lessons-error">
              {t("botsTeach.lessonsFailed", {
                defaultValue: "Could not read recorded lessons. ({{code}})",
                code: draftError,
              })}
            </Text>
          )}
          {drafts?.map((lesson) => (
            <LessonRow
              key={lesson.id}
              lesson={lesson}
              disabled={disabled}
              onOpen={openDraft}
              onDelete={deleteDraft}
            />
          ))}
        </>
      )}
    </>
  );
}

function LessonRow({
  lesson,
  disabled,
  onOpen,
  onDelete,
}: {
  lesson: SongTeachDraftSummary;
  disabled: boolean;
  onOpen(draftId: string): void;
  onDelete(draftId: string): void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpen(lesson.id), [lesson.id, onOpen]);
  const remove = useCallback(() => onDelete(lesson.id), [lesson.id, onDelete]);
  return (
    <View style={styles.row} testID="teach-lesson-row">
      <Text style={styles.muted}>
        {lesson.title} ·{" "}
        {t("botsTeach.lessonSteps", { defaultValue: "{{count}} steps", count: lesson.steps })}
      </Text>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled}
        onPress={open}
        testID="teach-lesson-open"
      >
        {t("botsTeach.lessonOpen", { defaultValue: "Open" })}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled}
        onPress={remove}
        testID="teach-lesson-delete"
      >
        {t("botsTeach.lessonDelete", { defaultValue: "Delete" })}
      </Button>
    </View>
  );
}
