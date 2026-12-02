// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { memo, useMemo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import {
  ComposerTrackPill,
  ComposerTrackRow,
  type ComposerTrackPillSegment,
} from "@/composer/tracks";
import { TaskListRow } from "@/components/task-list-row";
import { buildTaskProgressModel } from "@/composer/task-list/model";
import type { TodoEntry } from "@/types/stream";

export const AgentTaskList = memo(function AgentTaskList({
  tasks,
}: {
  tasks: TodoEntry[] | undefined;
}) {
  if (!tasks?.length) return null;
  return <TaskListCard tasks={tasks} />;
});

const TaskListCard = memo(function TaskListCard({ tasks }: { tasks: TodoEntry[] }) {
  const { t } = useTranslation();
  // The bar names the task count; the panel rows list the tasks in full, and the accessible name
  // keeps the current task readable without adding a truncated segment.
  const model = useMemo(() => buildTaskProgressModel({ tasks }), [tasks]);
  const segments = useMemo<ComposerTrackPillSegment[]>(
    () => [
      {
        bucket: null,
        text: t("message.todo.tasksProgress", {
          completed: model.completed,
          total: model.total,
        }),
      },
    ],
    [model, t],
  );
  const accessibilityLabel = useMemo(() => {
    const parts: string[] = [];
    if (model.currentTask) {
      parts.push(t("message.todo.currentTask", { task: model.currentTask }));
    }
    parts.push(t("message.todo.tasksProgress", { completed: model.completed, total: model.total }));
    return parts.join(". ");
  }, [model.currentTask, model.completed, model.total, t]);

  return (
    <ComposerTrackPill
      testID="agent-task-list-header"
      segments={segments}
      panelTitle={t("message.todo.title")}
      accessibilityLabel={accessibilityLabel}
    >
      {tasks.map((task, index) => (
        <ComposerTrackRow key={task.id ?? `${index}:${task.text}`}>
          <View style={styles.taskRow}>
            <TaskListRow task={task} />
          </View>
        </ComposerTrackRow>
      ))}
    </ComposerTrackPill>
  );
});

const styles = StyleSheet.create(() => ({
  // The task row draws its own icon and text; this only lets it span the shared row frame.
  // Basis stays `auto` so the text's width reaches the panel's measurement — see track.tsx.
  taskRow: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "auto",
    minWidth: 0,
  },
}));
