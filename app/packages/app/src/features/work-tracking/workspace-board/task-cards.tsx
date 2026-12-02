import { useIsCompactFormFactor } from "@/constants/layout";
import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import type {
  WorkspaceBoardColumn,
  WorkspaceBoardLocalTask,
} from "@getpaseo/protocol/workspace-board";
import type { WorkspaceBoardModel, WorkspaceTaskEditor } from "./model";
import type { WorkspaceBoardWorkspace } from "./panel";
import { workspaceBoardStatusOptions } from "./options";

export function TaskComposer({
  model,
  draft,
  columns,
  pending,
}: {
  model: WorkspaceBoardModel;
  draft: WorkspaceTaskEditor;
  columns: readonly WorkspaceBoardColumn[];
  pending: boolean;
}) {
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const validTitle = !!draft.title.trim() && draft.title.trim().length <= 200;
  const validDescription = draft.description.length <= 4000;
  const save = useCallback(() => {
    void model.saveLocalTask();
  }, [model]);
  const actions = useMemo(
    () => ({
      title: (title: string) => model.setTaskDraft({ title }),
      description: (description: string) => model.setTaskDraft({ description }),
      status: (id: string) => model.setTaskDraft({ columnId: id || null }),
      close: () => model.closeTaskEditor(),
      discard: () => model.clearTaskEditor(),
    }),
    [model],
  );
  const statusDisplay = useMemo(
    () => ({ label: columns.find((column) => column.id === draft.columnId)?.name ?? "Unassigned" }),
    [columns, draft.columnId],
  );
  const statusOptions = useMemo(() => workspaceBoardStatusOptions(columns), [columns]);
  const saveLabel = draft.taskId ? "Save task" : "Add task";
  return (
    <View style={styles.composer} testID="workspace-task-composer">
      <Text style={styles.heading}>{draft.taskId ? "Edit task" : "New task"}</Text>
      <Field
        label="Title"
        error={draft.title.trim().length > 200 ? "Use up to 200 characters." : null}
      >
        <FormTextInput
          accessibilityLabel="Task title"
          initialValue={draft.title}
          resetKey={`${draft.taskId ?? "new"}:title`}
          onChangeText={actions.title}
          placeholder="What needs to be done?"
          size={size}
          autoFocus
        />
      </Field>
      <Field label="Description" error={!validDescription ? "Use up to 4,000 characters." : null}>
        <FormTextInput
          accessibilityLabel="Task description"
          initialValue={draft.description}
          resetKey={`${draft.taskId ?? "new"}:description`}
          onChangeText={actions.description}
          placeholder="Add a description"
          multiline
          size={size}
        />
      </Field>
      <SelectField
        label="Status"
        size={size}
        value={draft.columnId ?? ""}
        selectedDisplay={statusDisplay}
        options={statusOptions}
        onChange={actions.status}
        placeholder="Status"
        emptyText="No statuses"
        disabled={pending}
      />
      <View style={styles.actions}>
        <Button size={size} disabled={pending || !validTitle || !validDescription} onPress={save}>
          {saveLabel}
        </Button>
        <Button size={size} variant="ghost" onPress={actions.close}>
          Close
        </Button>
        <Button size={size} variant="ghost" onPress={actions.discard}>
          Discard draft
        </Button>
      </View>
    </View>
  );
}

export function LocalTaskCard({
  task,
  model,
  columns,
  workspaces,
  pending,
  onOpenWorkspace,
}: {
  task: WorkspaceBoardLocalTask;
  model: WorkspaceBoardModel;
  columns: readonly WorkspaceBoardColumn[];
  workspaces: readonly WorkspaceBoardWorkspace[];
  pending: boolean;
  onOpenWorkspace(id: string): void;
}) {
  const linkedWorkspace = workspaces.find((workspace) => workspace.id === task.workspaceId);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const statusDisplay = useMemo(
    () => ({ label: columns.find((column) => column.id === task.columnId)?.name ?? "Unassigned" }),
    [columns, task.columnId],
  );
  const statusOptions = useMemo(() => workspaceBoardStatusOptions(columns), [columns]);
  const workspaceDisplay = useMemo(
    () => ({ label: linkedWorkspace?.title || linkedWorkspace?.name || "No workspace" }),
    [linkedWorkspace],
  );
  const workspaceOptions = useMemo(
    () => [
      { id: "none", value: "", label: "No workspace" },
      ...workspaces.map((workspace) => ({
        id: workspace.id,
        value: workspace.id,
        label: workspace.title || workspace.name,
      })),
    ],
    [workspaces],
  );
  const actions = useMemo(
    () => ({
      status: (id: string) => {
        void model.updateLocalTask(task.id, { columnId: id || null });
      },
      link: (id: string) => {
        void model.updateLocalTask(task.id, { workspaceId: id || null });
      },
      open: () => {
        if (linkedWorkspace) onOpenWorkspace(linkedWorkspace.id);
      },
      up: () => {
        void model.updateLocalTask(task.id, { rank: task.rank - 1 });
      },
      down: () => {
        void model.updateLocalTask(task.id, { rank: task.rank + 1 });
      },
      edit: () => model.editLocalTask(task),
      remove: () => {
        void model.deleteLocalTask(task.id);
      },
    }),
    [model, onOpenWorkspace, task, linkedWorkspace],
  );
  return (
    <View style={styles.card} testID={`local-task-${task.id}`}>
      <Text style={styles.heading}>{task.title}</Text>
      <StatusBadge label="Local task" variant="muted" />
      {task.description ? <Text style={styles.text}>{task.description}</Text> : null}
      <SelectField
        label="Task status"
        size={size}
        value={task.columnId ?? ""}
        selectedDisplay={statusDisplay}
        options={statusOptions}
        onChange={actions.status}
        placeholder="Status"
        emptyText="No statuses"
        disabled={pending}
      />
      <SelectField
        label="Linked workspace"
        size={size}
        value={linkedWorkspace?.id ?? ""}
        selectedDisplay={workspaceDisplay}
        options={workspaceOptions}
        onChange={actions.link}
        placeholder="Link workspace"
        emptyText="No workspaces"
        disabled={pending}
      />
      {linkedWorkspace ? (
        <Button size="sm" variant="ghost" onPress={actions.open}>
          Open workspace
        </Button>
      ) : null}
      <View style={styles.actions}>
        <Button size="sm" variant="ghost" disabled={pending || task.rank <= 0} onPress={actions.up}>
          Move up
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onPress={actions.down}>
          Move down
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onPress={actions.edit}>
          Edit task
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onPress={actions.remove}>
          Delete task
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    backgroundColor: theme.colors.surface0,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  composer: {
    backgroundColor: theme.colors.surface0,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing[3],
    gap: theme.spacing[3],
  },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2], alignItems: "center" },
}));
