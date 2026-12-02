import { useCallback, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { LessonEvidence, ProjectLessonView } from "./contracts";
import type { ProjectLessonsModel } from "./model";

export function ProjectLessonsPanel({
  model,
  evidence,
  onUse,
}: {
  model: ProjectLessonsModel;
  evidence: { reference: LessonEvidence; label: string }[];
  onUse(text: string): void;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disabled = !state.active || !state.available || state.busy;
  const editTitle = useCallback((title: string) => model.edit({ title }), [model]);
  const editText = useCallback((text: string) => model.edit({ text }), [model]);
  const editApplicability = useCallback(
    (applicability: string) => model.edit({ applicability }),
    [model],
  );
  const recall = useCallback(() => {
    void model.recall(onUse);
  }, [model, onUse]);
  return (
    <View style={styles.container} testID="project-lessons">
      <Text style={styles.heading}>Project lessons</Text>
      {!state.available ? (
        <Text style={styles.body}>
          Project lessons are unavailable on this computer. Update Amble to use them.
        </Text>
      ) : (
        <>
          <Button size={size} variant="outline" disabled={disabled} onPress={model.load}>
            Refresh lessons
          </Button>
          {state.loaded && !state.memoryEnabled && (
            <Text style={styles.body}>
              Enable Memory for this project to propose or recall lessons.
            </Text>
          )}
          <Field label="Lesson title">
            <FormTextInput
              key={`title-${state.draftVersion}`}
              initialValue={state.title}
              onChangeText={editTitle}
              accessibilityLabel="Lesson title"
              editable={!disabled}
              size={size}
            />
          </Field>
          <Field label="Correction to remember">
            <FormTextInput
              key={`text-${state.draftVersion}`}
              initialValue={state.text}
              onChangeText={editText}
              accessibilityLabel="Correction to remember"
              editable={!disabled}
              multiline
              size={size}
            />
          </Field>
          <Field label="Applies when">
            <FormTextInput
              key={`scope-${state.draftVersion}`}
              initialValue={state.applicability}
              onChangeText={editApplicability}
              accessibilityLabel="Applies when"
              editable={!disabled}
              size={size}
            />
          </Field>
          <Text style={styles.body}>
            Select evidence from this project. Proposing a lesson does not save a Memory decision.
          </Text>
          {state.evidence.length > 0 && (
            <View style={styles.selectedEvidence}>
              <Text style={styles.heading}>Selected evidence</Text>
              {state.evidence.map((reference) => (
                <SelectedEvidence
                  key={reference.id}
                  reference={reference}
                  model={model}
                  size={size}
                  disabled={disabled}
                />
              ))}
            </View>
          )}
          <View style={styles.actions}>
            {evidence.map((item) => (
              <EvidenceChoice
                key={item.reference.id}
                reference={item.reference}
                label={item.label}
                selected={state.evidence.some((row) => row.id === item.reference.id)}
                model={model}
                size={size}
                disabled={disabled}
              />
            ))}
          </View>
          {!evidence.length && !state.evidence.length && (
            <Text style={styles.body}>
              Select an eligible conversation correction or verification result first.
            </Text>
          )}
          <Button size={size} disabled={disabled || !proposalReady(state)} onPress={model.propose}>
            Propose lesson
          </Button>
          {state.lessons.map((lesson) => (
            <LessonRow
              key={`${lesson.id}-${lesson.revision}`}
              lesson={lesson}
              lessons={state.lessons}
              model={model}
              disabled={disabled}
              selected={state.selected.includes(lesson.id)}
            />
          ))}
          {state.loaded && !state.lessons.length && (
            <Text style={styles.body}>No eligible project lessons.</Text>
          )}
          <Button
            size={size}
            disabled={disabled || !state.selected.length || !state.memoryEnabled}
            onPress={recall}
          >
            Add selected lessons to request
          </Button>
        </>
      )}
      {state.error && (
        <Text accessibilityRole="alert" style={styles.body}>
          {state.error}
        </Text>
      )}
    </View>
  );
}
function proposalReady(state: ReturnType<ProjectLessonsModel["getState"]>) {
  return (
    state.loaded &&
    state.memoryEnabled &&
    !!state.title.trim() &&
    !!state.text.trim() &&
    !!state.applicability.trim() &&
    !!state.evidence.length
  );
}
interface EvidenceRowProps {
  reference: LessonEvidence;
  model: ProjectLessonsModel;
  size: "sm" | "md";
  disabled: boolean;
}
function SelectedEvidence({ reference, model, size, disabled }: EvidenceRowProps) {
  const remove = useCallback(() => model.selectEvidence(reference), [model, reference]);
  return (
    <View style={styles.selectedEvidence}>
      <Text selectable style={styles.body}>
        {reference.kind} · {reference.id} · Revision: {reference.revision}
      </Text>
      {reference.conversationId && (
        <Text selectable style={styles.body}>
          Conversation: {reference.conversationId}
          {reference.provider ? ` · ${reference.provider}` : ""}
        </Text>
      )}
      <Button
        size={size}
        variant="ghost"
        disabled={disabled}
        accessibilityLabel={`Remove evidence ${reference.kind} ${reference.id} at ${reference.revision}`}
        onPress={remove}
      >
        Remove evidence
      </Button>
    </View>
  );
}
function EvidenceChoice({
  reference,
  model,
  size,
  disabled,
  selected,
  label,
}: EvidenceRowProps & { selected: boolean; label: string }) {
  const select = useCallback(() => model.selectEvidence(reference), [model, reference]);
  return (
    <Button
      size={size}
      variant={selected ? "outline" : "ghost"}
      disabled={disabled}
      accessibilityLabel={`Select evidence ${label}`}
      onPress={select}
    >
      {selected ? "Selected: " : ""}
      {label}
    </Button>
  );
}
function LessonRow({
  lesson,
  lessons,
  model,
  disabled,
  selected,
}: {
  lesson: ProjectLessonView;
  lessons: ProjectLessonView[];
  model: ProjectLessonsModel;
  disabled: boolean;
  selected: boolean;
}) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [supersedes, setSupersedes] = useState<string | null>(null);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const options = lessons
    .filter((row) => row.status === "reviewed" && row.id !== lesson.id)
    .map((row) => ({ id: row.id, value: row.id, label: row.title }));
  const canReview = !disabled && lesson.freshness === "current";
  const acknowledge = useCallback(() => setAcknowledged((value) => !value), []);
  const changeSupersedes = useCallback(
    (id: string) => setSupersedes(id === "none" ? null : id),
    [],
  );
  const accept = useCallback(() => {
    void model.review(lesson, "accept", lesson.currentConflicts, supersedes ?? undefined);
  }, [model, lesson, supersedes]);
  const reject = useCallback(() => {
    void model.review(lesson, "reject", lesson.currentConflicts);
  }, [model, lesson]);
  const select = useCallback(() => model.select(lesson.id), [model, lesson.id]);
  const withdraw = useCallback(() => {
    void model.withdraw(lesson);
  }, [model, lesson]);
  return (
    <View style={styles.row}>
      <Text style={styles.heading}>{lesson.title}</Text>
      <Text style={styles.body}>
        {lesson.status} · {lesson.freshness}
      </Text>
      <Text style={styles.body}>{lesson.text}</Text>
      <Text style={styles.body}>Applies when: {lesson.applicability}</Text>
      <Text style={styles.body}>
        Evidence:{" "}
        {lesson.evidence.map((row) => `${row.kind} · ${row.id} · ${row.revision}`).join("; ")}
      </Text>
      {lesson.suggestedDecisionId && (
        <Text style={styles.body}>Matching Memory decision: {lesson.suggestedDecisionId}</Text>
      )}
      {lesson.currentConflicts.length > 0 && (
        <>
          <Text style={styles.body}>
            Conflicting Memory decisions: {lesson.currentConflicts.join(", ")}
          </Text>
          <Button size={size} variant="outline" disabled={!canReview} onPress={acknowledge}>
            {acknowledged ? "Conflicts acknowledged" : "Acknowledge conflicting decisions"}
          </Button>
        </>
      )}
      {lesson.status === "proposed" && (
        <>
          {!!options.length && (
            <SelectField
              label="Supersedes reviewed lesson"
              value={supersedes}
              selectedDisplay={options.find((row) => row.id === supersedes) ?? null}
              options={[{ id: "none", value: "none", label: "Keep existing lessons" }, ...options]}
              onChange={changeSupersedes}
              placeholder="Keep existing lessons"
              emptyText="No reviewed lessons"
              size={size}
              disabled={!canReview}
            />
          )}
          <View style={styles.actions}>
            <Button
              size={size}
              disabled={!canReview || (lesson.currentConflicts.length > 0 && !acknowledged)}
              onPress={accept}
            >
              Save reviewed decision
            </Button>
            <Button size={size} variant="ghost" disabled={!canReview} onPress={reject}>
              Reject proposal
            </Button>
          </View>
        </>
      )}
      {lesson.status === "reviewed" && (
        <View style={styles.actions}>
          <Button
            size={size}
            variant={selected ? "outline" : "ghost"}
            disabled={!canReview}
            onPress={select}
          >
            {selected ? "Selected for request" : "Select for request"}
          </Button>
          <Button size={size} variant="outline" disabled={disabled} onPress={withdraw}>
            Withdraw lesson
          </Button>
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[4] },
  row: {
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingTop: theme.spacing[4],
  },
  selectedEvidence: { gap: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.base, fontWeight: "600" },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
