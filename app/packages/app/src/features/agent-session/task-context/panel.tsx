import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import { scopedProjectMemoryRepository } from "@/features/knowledge-and-memory/project-memory/persistence/index";
import type { ProjectMemoryClient } from "@/features/knowledge-and-memory/project-memory/persistence/index";
import type { Decision } from "@/features/knowledge-and-memory/project-memory/contracts/index";
import { openTaskContext, type TaskContextModel, type TaskContextState } from "./model";
import type { TaskContextClient, TaskContextPlan, TaskContextScope } from "./contracts";

interface ContextRowProps {
  model: TaskContextModel;
  busy: boolean;
  size: "sm" | "md";
}
function CandidateRow({
  item,
  selected,
  model,
  busy,
  size,
}: ContextRowProps & { item: TaskContextPlan["available"][number]; selected: boolean }) {
  const select = useCallback(() => model.select(item.id), [model, item.id]);
  const exclude = useCallback(() => model.exclude(item.id), [model, item.id]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{item.title}</Text>
      <Text selectable style={styles.detail}>
        {item.scope} · revision {item.revision}
        {"\n"}
        {item.reason}
      </Text>
      <View style={styles.actions}>
        <Button
          size={size}
          variant="outline"
          disabled={busy}
          accessibilityLabel={"Select " + item.title}
          accessibilityState={accessibilityState}
          onPress={select}
        >
          {selected ? "Selected" : "Select"}
        </Button>
        <Button
          size={size}
          variant="ghost"
          disabled={busy}
          accessibilityLabel={"Exclude " + item.title}
          onPress={exclude}
        >
          Exclude
        </Button>
      </View>
    </View>
  );
}
function ExcludedRow({
  item,
  model,
  busy,
  size,
}: ContextRowProps & { item: TaskContextPlan["excluded"][number] }) {
  const select = useCallback(() => model.select(item.id), [model, item.id]);
  return (
    <View style={styles.row}>
      <Text style={styles.detail}>
        Excluded: {item.id} · {item.reason}
      </Text>
      <Button size={size} variant="ghost" disabled={busy} onPress={select}>
        Select {item.id}
      </Button>
    </View>
  );
}
function DecisionRow({
  item,
  source,
  selected,
  model,
  busy,
  size,
}: ContextRowProps & {
  item: Decision;
  source: TaskContextState["memorySources"][string] | undefined;
  selected: boolean;
}) {
  const select = useCallback(() => model.selectDecision(item.id), [model, item.id]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{item.title}</Text>
      <Text selectable style={styles.detail}>
        {source?.scope ?? "worktree"} · read revision {source?.revision ?? "unavailable"}
        {"\n"}
        {selected
          ? "Explicit selection for this request"
          : "Available on demand; select for this request"}
        {"\n"}Edited {item.updatedAt}
      </Text>
      <Button
        size={size}
        variant="outline"
        disabled={busy}
        accessibilityLabel={"Select decision " + item.title}
        accessibilityState={accessibilityState}
        onPress={select}
      >
        {selected ? "Selected" : "Select decision"}
      </Button>
    </View>
  );
}
export function TaskContextPanel({
  model,
  onUse,
}: {
  model: TaskContextModel;
  onUse(selection: DesignContextSelection): Promise<void>;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const candidates = [...(state.plan?.selected ?? []), ...(state.plan?.available ?? [])];
  const prepareManual = useCallback(() => {
    void model.prepare("manual");
  }, [model]);
  const prepareSuggested = useCallback(() => {
    void model.prepare("suggested");
  }, [model]);
  const usePlan = useCallback(() => {
    void model.use(onUse);
  }, [model, onUse]);
  return (
    <View style={styles.stack} testID="task-context-panel">
      <Text style={styles.title}>Task context plan</Text>
      <Text style={styles.detail}>
        Choose guidance for this request. Mandatory host guidance and tool permissions keep their
        existing scope.
      </Text>
      <FormTextInput
        initialValue={state.objective}
        onChangeText={model.setObjective}
        accessibilityLabel="Task context objective"
        placeholder="What will this request accomplish?"
        multiline
        maxLength={4000}
      />
      <View style={styles.actions}>
        <Button
          size={size}
          variant="outline"
          disabled={state.busy || !state.objective.trim()}
          onPress={prepareManual}
        >
          Prepare selected context
        </Button>
        <Button
          size={size}
          variant="outline"
          disabled={state.busy || !state.objective.trim()}
          onPress={prepareSuggested}
        >
          Suggest context
        </Button>
      </View>
      {state.plan ? (
        <>
          <Text style={styles.detail}>
            Plan {state.plan.id.slice(0, 12)} · {state.plan.estimatedBytes} estimated UTF-8 bytes /{" "}
            {state.plan.maxBytes} byte bound. Native token use is unknown.
          </Text>
          {candidates.map((item) => (
            <CandidateRow
              key={item.id}
              item={item}
              selected={state.selectedIds.includes(item.id)}
              model={model}
              busy={state.busy}
              size={size}
            />
          ))}
          {state.plan.excluded.map((item) => (
            <ExcludedRow key={item.id} item={item} model={model} busy={state.busy} size={size} />
          ))}
          <Text style={styles.title}>Memory decisions</Text>
          {state.memoryStatus ? <Text style={styles.detail}>{state.memoryStatus}</Text> : null}
          {state.decisions.map((item) => (
            <DecisionRow
              key={item.id}
              item={item}
              source={state.memorySources[item.id]}
              selected={state.selectedDecisions.includes(item.id)}
              model={model}
              busy={state.busy}
              size={size}
            />
          ))}
          {state.dirty ? (
            <Text style={styles.detail}>Selection changed. Prepare the plan again before use.</Text>
          ) : null}
          <Button
            size={size}
            disabled={
              state.busy ||
              state.dirty ||
              (!state.plan.selected.length && !state.selectedDecisions.length)
            }
            onPress={usePlan}
          >
            Add plan to request
          </Button>
        </>
      ) : null}
      {state.error ? (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          {state.error}. Check access or prepare a fresh plan.
        </Text>
      ) : null}
    </View>
  );
}
export function TaskContext({
  scope,
  client,
  memoryClient,
  cwd,
  active,
  onUse,
}: {
  scope: TaskContextScope;
  client: TaskContextClient | null;
  memoryClient: ProjectMemoryClient | null;
  cwd: string;
  active: boolean;
  onUse(selection: DesignContextSelection): Promise<void>;
}) {
  return (
    <ScopedTaskContext
      key={[scope.projectId, scope.workspaceId, scope.agentId, cwd].join(":")}
      scope={scope}
      client={client}
      memoryClient={memoryClient}
      cwd={cwd}
      active={active}
      onUse={onUse}
    />
  );
}
function ScopedTaskContext(props: Parameters<typeof TaskContext>[0]) {
  const [model] = useState(() =>
    openTaskContext(
      props.scope,
      props.client,
      props.memoryClient
        ? scopedProjectMemoryRepository(props.memoryClient, props.cwd, () => props.scope.agentId)
        : null,
    ),
  );
  useEffect(() => {
    model.configure(
      props.client,
      props.memoryClient
        ? scopedProjectMemoryRepository(props.memoryClient, props.cwd, () => props.scope.agentId)
        : null,
    );
    model.setActive(props.active);
    return () => model.close();
  }, [model, props.active, props.client, props.memoryClient, props.cwd, props.scope.agentId]);
  return <TaskContextPanel model={model} onUse={props.onUse} />;
}
const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3], minWidth: 0 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  row: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
