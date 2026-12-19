import { useCallback, useMemo, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import type { BotKnowledgeSnapshot } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { styles } from "../styles";
import { clearRecordedSteps, useRecordedSteps } from "../../teach-recorder";
import { TeachLessons, type TeachLessonPort } from "./lessons";
import {
  TEACH_PROPOSAL_MAX,
  TEACH_TEXT_MAX,
  TEACH_TITLE_MAX,
  emptyTeachDraft,
  prepareTeachRequest,
  teachAvailability,
  teachDraftError,
  type TeachDraft,
  type TeachDraftError,
  type TeachMode,
  type TeachWant,
} from "./model";

/**
 * "Teach this Bot": the Owner describes a task, pastes the steps they took, or reviews a recorded
 * lesson. The request is staged into the unsent composer (the `addContext` port; never sent from
 * here). Owner-only by construction: the Knowledge panel is an Owner surface and the host refuses
 * any other session.
 */
export function BotsTeachSection({
  dotId,
  snapshot,
  addContext,
  teach,
  disabled,
  notify,
}: {
  /** The Bot taught; its recorded steps (ADR-0182), if any, are offered below. */
  dotId?: string;
  snapshot: BotKnowledgeSnapshot | null;
  addContext?: (text: string) => Promise<void>;
  /** Durable Owner-only lessons (ADR-0162). Absent on a host without `botTeachDrafts`. */
  teach?: TeachLessonPort;
  disabled: boolean;
  notify(message: string): void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<TeachDraft>(emptyTeachDraft);
  const [preparing, setPreparing] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const recorded = useRecordedSteps(dotId ?? "");
  const [usedRecorded, setUsedRecorded] = useState(false);
  const useRecorded = useCallback(() => {
    if (!recorded || !dotId) return;
    // The steps become editable text in the form; they are not staged or sent until the Owner prepares the request.
    setDraft((d) => ({ ...d, mode: "steps", text: recorded.text }));
    setFormKey((key) => key + 1);
    setUsedRecorded(true);
    clearRecordedSteps(dotId);
  }, [recorded, dotId]);
  const discardRecorded = useCallback(() => {
    if (dotId) clearRecordedSteps(dotId);
  }, [dotId]);
  const availability = teachAvailability(snapshot);
  const error = teachDraftError(draft);
  // An empty form is quiet; a real problem is shown once the Owner has typed something.
  const shownError = draft.text.trim() || draft.title.trim() ? error : null;
  const modeOptions = useMemo(
    () => [
      {
        value: "describe" as const,
        label: t("botsTeach.modeDescribe", { defaultValue: "Describe it" }),
      },
      {
        value: "steps" as const,
        label: t("botsTeach.modeSteps", { defaultValue: "Paste my steps" }),
      },
    ],
    [t],
  );
  const wantOptions = useMemo(
    () => [
      {
        value: "any" as const,
        label: t("botsTeach.wantAny", { defaultValue: "Let the Bot decide" }),
      },
      { value: "fact" as const, label: t("botsTeach.wantFact", { defaultValue: "A fact" }) },
      { value: "skill" as const, label: t("botsTeach.wantSkill", { defaultValue: "A skill" }) },
      {
        value: "instruction" as const,
        label: t("botsTeach.wantInstruction", { defaultValue: "An instruction" }),
      },
    ],
    [t],
  );
  const setMode = useCallback((mode: TeachMode) => setDraft((d) => ({ ...d, mode })), []);
  const setWant = useCallback((want: TeachWant) => setDraft((d) => ({ ...d, want })), []);
  const setTitle = useCallback((title: string) => setDraft((d) => ({ ...d, title })), []);
  const setText = useCallback((text: string) => setDraft((d) => ({ ...d, text })), []);
  const prepare = useCallback(() => {
    if (!addContext || teachDraftError(draft)) return;
    setPreparing(true);
    void addContext(prepareTeachRequest(draft))
      .then(() => {
        // The text now lives in the composer; clear the form so it is not staged twice.
        setDraft(emptyTeachDraft());
        setFormKey((key) => key + 1);
        notify(
          t("botsTeach.prepared", {
            defaultValue:
              "Teaching request prepared in the unsent Amble composer. Review and send it there. Proposals appear below under Reviewed learning, and nothing changes until you approve one.",
          }),
        );
        return undefined;
      })
      .catch(() =>
        notify(
          t("botsTeach.failed", {
            defaultValue:
              "Could not prepare the teaching request. Your text is still here. (BOT_KNOWLEDGE_UNAVAILABLE)",
          }),
        ),
      )
      .finally(() => setPreparing(false));
  }, [addContext, draft, notify, t]);
  if (!addContext) return null;
  const blocked = !availability.ready ? availability.reason : null;
  const errorText: Record<TeachDraftError, string> = {
    secret: t("botsTeach.secret", {
      defaultValue:
        "This looks like it contains a password, key or token. Remove it and say where the Bot should ask you for it instead. (BOT_TEACH_SECRET)",
    }),
    text_too_long: t("botsTeach.tooLong", {
      defaultValue: "Keep the teaching to {{max}} characters. (BOT_TEACH_TEXT_TOO_LONG)",
      max: TEACH_TEXT_MAX,
    }),
    title_too_long: t("botsTeach.titleTooLong", {
      defaultValue: "Keep the name to {{max}} characters. (BOT_TEACH_TITLE_TOO_LONG)",
      max: TEACH_TITLE_MAX,
    }),
    text_required: "",
  };
  const blockedText: Record<"research_off" | "learning_off" | "not_enrolled", string> = {
    research_off: t("botsTeach.needResearch", {
      defaultValue: "Allow Research records under Access & permissions before teaching.",
    }),
    learning_off: t("botsTeach.needLearning", {
      defaultValue: "Allow Reviewed learning proposals under Access & permissions before teaching.",
    }),
    not_enrolled: t("botsTeach.needEnrollment", {
      defaultValue:
        "This conversation is not enrolled in learning. Teach from a new, empty conversation with learning allowed.",
    }),
  };
  const textLabel =
    draft.mode === "steps"
      ? t("botsTeach.stepsLabel", { defaultValue: "The steps you took" })
      : t("botsTeach.textLabel", { defaultValue: "What should it learn?" });
  return (
    <SettingsSection title={t("botsTeach.title", { defaultValue: "Teach this Bot" })}>
      <Text style={styles.muted}>
        {t("botsTeach.hint", {
          defaultValue:
            "Describe a task, or paste the steps you took. The Bot turns it into proposals you review below. Nothing changes until you approve one, and the Bot cannot approve its own.",
        })}
      </Text>
      {recorded && (
        <>
          <Text style={styles.muted} testID="teach-recorded-ready">
            {t("botsTeach.recReady", { count: recorded.count })}
          </Text>
          <Button
            variant="outline"
            disabled={disabled}
            onPress={useRecorded}
            testID="teach-recorded-use"
          >
            {t("botsTeach.recUse")}
          </Button>
          <Button variant="outline" onPress={discardRecorded} testID="teach-recorded-discard">
            {t("botsTeach.recDiscard")}
          </Button>
        </>
      )}
      {usedRecorded && !recorded && (
        <Text style={styles.muted} testID="teach-recorded-used">
          {t("botsTeach.recUsed")}
        </Text>
      )}
      <TeachLessons
        dotId={dotId}
        teach={teach}
        addContext={addContext}
        disabled={disabled}
        notify={notify}
      />
      <SegmentedControl wrap value={draft.mode} onValueChange={setMode} options={modeOptions} />
      <Field label={t("botsTeach.wantLabel", { defaultValue: "What should it become?" })}>
        <SegmentedControl wrap value={draft.want} onValueChange={setWant} options={wantOptions} />
      </Field>
      <Field label={t("botsTeach.titleLabel", { defaultValue: "Name (optional)" })}>
        <FormTextInput
          key={`title-${formKey}`}
          accessibilityLabel={t("botsTeach.titleLabel", { defaultValue: "Name (optional)" })}
          initialValue={draft.title}
          onChangeText={setTitle}
          maxLength={TEACH_TITLE_MAX + 40}
        />
      </Field>
      <Field label={textLabel}>
        <FormTextInput
          key={`text-${formKey}`}
          accessibilityLabel={textLabel}
          initialValue={draft.text}
          onChangeText={setText}
          maxLength={TEACH_TEXT_MAX + 400}
          multiline
          style={styles.editor}
        />
      </Field>
      <Text style={styles.muted}>
        {t("botsTeach.counter", {
          defaultValue: "{{count}} of {{max}} characters",
          count: draft.text.trim().length,
          max: TEACH_TEXT_MAX,
        })}
      </Text>
      {shownError && (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorText[shownError]}
        </Text>
      )}
      {blocked && blocked !== "loading" && <Text style={styles.muted}>{blockedText[blocked]}</Text>}
      {availability.ready && !availability.memoryApprovable && (
        <Text style={styles.muted}>
          {t("botsTeach.needMemory", {
            defaultValue:
              "Explicit specialist memories is off, so you can review facts but not save them until you allow it.",
          })}
        </Text>
      )}
      <Text style={styles.muted}>
        {t("botsTeach.limits", {
          defaultValue: "At most {{count}} proposals come from one teaching.",
          count: TEACH_PROPOSAL_MAX,
        })}
      </Text>
      <Button disabled={disabled || preparing || !availability.ready || !!error} onPress={prepare}>
        {t("botsTeach.prepare", { defaultValue: "Prepare teaching request" })}
      </Button>
    </SettingsSection>
  );
}
