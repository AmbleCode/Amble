import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import type { MemoryState, ProjectMemoryModel } from "./model";
import type { Decision } from "./brief";
import type { MemoryScope } from "./repository";
import type { MemoryCaptureSource } from "./capture";
import { MemoryCapturePanel } from "./capture-panel";
import {
  ProjectLessonsPanel,
  type ProjectLessonsModel,
  type LessonEvidence,
} from "@/features/knowledge-and-memory/project-lessons";

function memoryLoadLabel(
  state: Pick<MemoryState, "status" | "busy">,
  copy: (key: string, defaultValue: string) => string,
) {
  if (state.busy) return copy("loading", "Working…");
  if (state.status === "ready") return copy("reload", "Reload saved brief");
  return copy("load", "Load saved brief");
}

export function ProjectMemoryPanel({
  model,
  onUse,
  applying,
  captureSources = [],
  lessons,
}: {
  model: ProjectMemoryModel;
  onUse(selection: DesignContextSelection): Promise<void>;
  applying: boolean;
  captureSources?: readonly MemoryCaptureSource[];
  lessons?: {
    model: ProjectLessonsModel;
    evidence: { reference: LessonEvidence; label: string }[];
  };
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const { t } = useTranslation();
  const copy = useCallback(
    (key: string, defaultValue: string) => t(`projectMemory.${key}`, { defaultValue }),
    [t],
  );
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disabled = state.busy || applying || !state.active || !state.visible;
  const memoryDisabled = disabled || state.scope === "off" || !!state.repositoryError;
  const setScope = useCallback((scope: MemoryScope) => void model.setScope(scope), [model]);
  const scopeOptions = useMemo(
    () => [
      { id: "worktree", value: "worktree" as const, label: t("repositoryMemory.worktree") },
      { id: "repository", value: "repository" as const, label: t("repositoryMemory.repository") },
      { id: "off", value: "off" as const, label: t("repositoryMemory.off") },
    ],
    [t],
  );
  const loadLabel = memoryLoadLabel(state, copy);
  const toggleRecall = useCallback(() => void model.toggleRecall(), [model]);
  const useSelected = useCallback(() => void model.useSelected(onUse), [model, onUse]);
  const useLesson = useCallback(
    (text: string) => {
      if (!disabled) void onUse({ text, files: [] });
    },
    [disabled, onUse],
  );
  const setTitle = useCallback((title: string) => model.setDraft({ title }), [model]);
  const setText = useCallback((text: string) => model.setDraft({ text }), [model]);
  const setKind = useCallback((kind: Decision["kind"]) => model.setDraft({ kind }), [model]);
  const options = useMemo(
    () => [
      { value: "decision" as const, label: copy("decision", "Decision") },
      { value: "convention" as const, label: copy("convention", "Convention") },
      { value: "question" as const, label: copy("question", "Open question") },
    ],
    [copy],
  );
  const rows = useMemo(
    () =>
      state.brief.decisions.map((decision) => ({
        decision,
        select: () => model.select(decision.id),
        edit: () => model.edit(decision.id),
        toggle: () => void model.toggleRecall(decision.id),
        remove: async () => {
          if (
            await confirmDialog({
              title: copy("removeTitle", "Remove saved decision?"),
              message: copy(
                "removeBody",
                "Earlier requests keep their inserted guidance. This removes the saved entry from future recall.",
              ),
              confirmLabel: copy("remove", "Remove"),
              cancelLabel: copy("cancel", "Cancel"),
              destructive: true,
            })
          )
            await model.remove(decision.id);
        },
      })),
    [state.brief.decisions, model, copy],
  );
  return (
    <View style={styles.container} testID="project-memory-panel">
      <Text style={styles.body}>
        {copy(
          "scope",
          "Saved guidance is added only to a request you select. Current instructions and permissions still apply. Native provider memory stays separate.",
        )}
      </Text>
      <Button size={size} variant="outline" disabled={disabled} onPress={model.load}>
        {loadLabel}
      </Button>
      <MemoryError state={state} copy={copy} />
      {lessons && (
        <ProjectLessonsPanel model={lessons.model} evidence={lessons.evidence} onUse={useLesson} />
      )}
      {state.status === "ready" ? (
        <>
          <ProjectMemoryScopeControls
            state={state}
            size={size}
            scopeOptions={scopeOptions}
            setScope={setScope}
            disabled={disabled}
            memoryDisabled={memoryDisabled}
            toggleRecall={toggleRecall}
            model={model}
            copy={copy}
          />
          <MemoryCapturePanel
            sources={captureSources}
            model={model}
            disabled={memoryDisabled}
            size={size}
          />
          {rows.map(({ decision, select, edit, toggle, remove }) => (
            <View key={decision.id} style={styles.entry}>
              <Text style={styles.title}>
                {decision.title} · {decision.kind}
              </Text>
              <Text style={styles.text}>{decision.text}</Text>
              <Text style={styles.body}>
                {copy("origin", "Origin")}:{" "}
                {decision.origin.conversationId ?? copy("manual", "Manual entry")} ·{" "}
                {decision.origin.provider ?? copy("unspecified", "No provider selected")} ·{" "}
                {decision.updatedAt}
              </Text>
              {state.sources[decision.id] ? (
                <Text style={styles.body}>
                  {t("repositoryMemory.sourceWorktree")}:{" "}
                  {state.sources[decision.id]!.sourceWorktree} · {t("repositoryMemory.author")}:{" "}
                  {state.sources[decision.id]!.authorAgent ?? copy("manual", "Manual entry")} ·{" "}
                  {state.sources[decision.id]!.savedAt} · {t("repositoryMemory.basedOnRevision")}:{" "}
                  {state.sources[decision.id]!.basedOnRevision ?? t("repositoryMemory.initialSave")}
                </Text>
              ) : (
                <Text style={styles.body}>{t("repositoryMemory.worktree")}</Text>
              )}
              <View style={styles.actions}>
                <Button
                  size={size}
                  variant="outline"
                  disabled={memoryDisabled || !state.brief.recall || !decision.recall}
                  accessibilityLabel={`${state.selected.includes(decision.id) ? "Deselect" : "Select"} ${decision.title}`}
                  onPress={select}
                >
                  {state.selected.includes(decision.id)
                    ? copy("selected", "Selected")
                    : copy("select", "Select")}
                </Button>
                <Button size={size} variant="ghost" disabled={memoryDisabled} onPress={edit}>
                  {copy("edit", "Edit")}
                </Button>
                <Button size={size} variant="ghost" disabled={memoryDisabled} onPress={toggle}>
                  {decision.recall
                    ? copy("exclude", "Exclude from recall")
                    : copy("include", "Allow recall")}
                </Button>
                <Button size={size} variant="outline" disabled={memoryDisabled} onPress={remove}>
                  {copy("remove", "Remove")}
                </Button>
              </View>
            </View>
          ))}
          {state.brief.decisions.length ? (
            <>
              <Button
                size={size}
                variant="secondary"
                disabled={memoryDisabled || !state.brief.recall || !state.selected.length}
                onPress={useSelected}
              >
                {copy("use", "Add selected decisions to request")}
              </Button>
              {!state.selected.length ? (
                <Text style={styles.body}>
                  {copy("selectHint", "Select the decisions to add to your unsent request.")}
                </Text>
              ) : null}
            </>
          ) : null}
          <SegmentedControl
            size={size}
            value={state.draft.kind}
            onValueChange={setKind}
            options={options}
          />
          {state.draft.capture ? (
            <Text style={styles.body} accessibilityLiveRegion="polite">
              {copy("capture.proposal", "Proposed entry from conversation")}:{" "}
              {state.draft.capture.conversationId} ·{" "}
              {state.draft.capture.provider ?? copy("unspecified", "No provider selected")} ·{" "}
              {state.draft.capture.timestamp}
            </Text>
          ) : null}
          {state.captureUndo ? (
            <Button size={size} variant="ghost" disabled={disabled} onPress={model.undoCapture}>
              {copy("capture.undo", "Undo capture")}
            </Button>
          ) : null}
          <Field label={copy("title", "Title")}>
            <FormTextInput
              key={`title-${state.draftVersion}`}
              initialValue={state.draft.title}
              onChangeText={setTitle}
              editable={!disabled}
              size={size}
              accessibilityLabel={copy("title", "Title")}
            />
          </Field>
          <Field label={copy("guidance", "Project guidance")}>
            <FormTextInput
              key={`text-${state.draftVersion}`}
              initialValue={state.draft.text}
              onChangeText={setText}
              editable={!disabled}
              size={size}
              multiline
              accessibilityLabel={copy("guidance", "Project guidance")}
            />
          </Field>
          <Text style={styles.body}>
            {copy(
              "saveScope",
              "Save only guidance you approve for this project. Recalled guidance never grants permission.",
            )}
          </Text>
          {state.scope === "repository" ? (
            <Text style={styles.body}>{t("repositoryMemory.stableHint")}</Text>
          ) : null}
          <View style={styles.actions}>
            <Button
              size={size}
              variant="default"
              disabled={memoryDisabled}
              onPress={model.saveDecision}
            >
              {state.draft.id ? copy("saveEdit", "Save changes") : copy("save", "Save decision")}
            </Button>
            <Button size={size} variant="ghost" disabled={disabled} onPress={model.cancelEdit}>
              {copy("cancel", "Cancel edit")}
            </Button>
          </View>
        </>
      ) : null}
    </View>
  );
}
function MemoryError({
  state,
  copy,
}: {
  state: MemoryState;
  copy(key: string, value: string): string;
}) {
  if (!state.error) return null;
  return (
    <Text style={styles.body} accessibilityRole="alert">
      {state.error === "PROJECT_BRIEF_CAPTURE_CHANGED"
        ? copy(
            "capture.changed",
            "This entry came from another conversation. Return to that conversation, undo the capture, or cancel the edit before saving here.",
          )
        : copy(
            "error",
            "The brief operation could not complete. Your draft is retained. Reload before retrying a conflict.",
          )}{" "}
      ({state.error})
    </Text>
  );
}
interface ProjectMemoryScopeControlsProps {
  state: MemoryState;
  size: "sm" | "md";
  scopeOptions: Array<{ id: string; value: MemoryScope; label: string }>;
  setScope(scope: MemoryScope): void;
  disabled: boolean;
  memoryDisabled: boolean;
  toggleRecall(): void;
  model: ProjectMemoryModel;
  copy(key: string, defaultValue: string): string;
}

function ProjectMemoryScopeControls({
  state,
  size,
  scopeOptions,
  setScope,
  disabled,
  memoryDisabled,
  toggleRecall,
  model,
  copy,
}: ProjectMemoryScopeControlsProps) {
  const { t } = useTranslation();
  return (
    <>
      <SelectField
        label={t("repositoryMemory.scopeLabel")}
        size={size}
        value={state.scope}
        selectedDisplay={scopeOptions.find((option) => option.value === state.scope) ?? null}
        options={scopeOptions}
        onChange={setScope}
        placeholder={t("repositoryMemory.scopeLabel")}
        emptyText={t("repositoryMemory.scopeLabel")}
        disabled={disabled}
        testID="project-memory-scope"
        triggerTestID="project-memory-scope-trigger"
      />
      <Text style={styles.body}>
        {t(state.scope === "off" ? "repositoryMemory.offHint" : "repositoryMemory.scopeHint")}
      </Text>
      {state.repositoryError ? (
        <Text style={styles.body} accessibilityRole="alert">
          {t("repositoryMemory.unavailable")}
        </Text>
      ) : null}
      {state.scope === "repository" && !state.repositoryError ? (
        <Text style={styles.body}>
          {t("repositoryMemory.repositoryRevision")}:{" "}
          {state.repositoryRevision ?? copy("notSaved", "Not saved yet")}
        </Text>
      ) : null}
      {state.superseded ? (
        <Text style={styles.body}>
          {t("repositoryMemory.superseded", { total: state.superseded })}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button size={size} variant="outline" disabled={memoryDisabled} onPress={toggleRecall}>
          {state.brief.recall
            ? copy("disableRecall", "Disable decision recall")
            : copy("enableRecall", "Enable decision recall")}
        </Button>
        {state.conversationId ? (
          <Button
            size={size}
            variant="outline"
            disabled={memoryDisabled}
            onPress={model.toggleContribution}
          >
            {state.brief.blockedConversations.includes(state.conversationId)
              ? copy("allowContribution", "Allow saves from this conversation")
              : copy("blockContribution", "Block saves from this conversation")}
          </Button>
        ) : null}
      </View>
      <Text style={styles.body}>
        {copy("revision", "Read revision")}: {state.revision ?? copy("notSaved", "Not saved yet")}
      </Text>
      {!state.brief.decisions.length ? (
        <Text style={styles.body}>{copy("empty", "No saved decisions yet.")}</Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[4] },
  entry: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  title: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
  },
  text: { fontSize: theme.fontSize.content, color: theme.colors.foreground },
  body: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));
