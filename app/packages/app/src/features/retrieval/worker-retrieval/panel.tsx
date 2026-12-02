import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { TaskContextScope } from "@/features/agent-session/task-context";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import {
  openWorkerRetrieval,
  retrievalResultKey,
  type RetrievalChannel,
  type WorkerRetrievalClient,
  type WorkerRetrievalModel,
  type WorkerRetrievalReport,
  type WorkerRetrievalResult,
} from "./model";

type RetrievalField = Parameters<WorkerRetrievalModel["set"]>[0];
interface RowProps {
  model: WorkerRetrievalModel;
  busy: boolean;
  size: "sm" | "md";
}
const assignmentFields: readonly (readonly [RetrievalField, string])[] = [
  ["objective", "Worker objective"],
  ["ownedArea", "Owned area"],
  ["knownFiles", "Known files, one relative path per line"],
  ["decisions", "Relevant decisions, one per line"],
  ["evidenceNeeded", "Evidence needed, one dependency per line"],
];
const channels: readonly RetrievalChannel[] = ["lexical", "knowledge", "semantic"];
function AssignmentField({
  field,
  label,
  value,
  model,
}: {
  field: RetrievalField;
  label: string;
  value: string;
  model: WorkerRetrievalModel;
}) {
  const change = useCallback((next: string) => model.set(field, next), [model, field]);
  return (
    <Field label={label}>
      <FormTextInput
        initialValue={value}
        onChangeText={change}
        accessibilityLabel={label}
        multiline
        maxLength={field === "objective" ? 4000 : 6000}
      />
    </Field>
  );
}
function ChannelButton({
  channel,
  selected,
  model,
  busy,
  size,
}: RowProps & { channel: RetrievalChannel; selected: boolean }) {
  const toggle = useCallback(() => model.toggleChannel(channel), [model, channel]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      size={size}
      variant="outline"
      disabled={busy}
      accessibilityLabel={channel + " retrieval"}
      accessibilityState={accessibilityState}
      onPress={toggle}
    >
      {channel}
      {selected ? " selected" : ""}
    </Button>
  );
}
function PassageRow({
  item,
  selected,
  model,
  busy,
  size,
}: RowProps & { item: WorkerRetrievalResult; selected: boolean }) {
  const select = useCallback(() => model.select(retrievalResultKey(item)), [model, item]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <View style={styles.row}>
      <Text selectable style={styles.title}>
        {item.path}:{item.line}
      </Text>
      <Text selectable style={styles.detail}>
        {item.channel} · revision {item.revision}
        {"\n"}
        {item.text}
      </Text>
      <Button
        size={size}
        variant="outline"
        disabled={busy}
        accessibilityLabel={"Select passage " + item.path + " line " + item.line}
        accessibilityState={accessibilityState}
        onPress={select}
      >
        {selected ? "Selected" : "Select passage"}
      </Button>
    </View>
  );
}
function dependencyEntries(dependencies: WorkerRetrievalReport["missingDependencies"]) {
  const counts = new Map<string, number>();
  return dependencies.map((item) => {
    const identity = JSON.stringify(item);
    const occurrence = counts.get(identity) ?? 0;
    counts.set(identity, occurrence + 1);
    return { item, key: identity + ":" + occurrence };
  });
}
export function WorkerRetrievalPanel({
  model,
  onUse,
}: {
  model: WorkerRetrievalModel;
  onUse(selection: DesignContextSelection): Promise<void>;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const start = useCallback(() => {
    void model.start();
  }, [model]);
  const round = useCallback(() => {
    void model.round();
  }, [model]);
  const useEvidence = useCallback(() => {
    void model.use(onUse);
  }, [model, onUse]);
  const setQuery = useCallback((value: string) => model.set("query", value), [model]);
  const setUnresolved = useCallback((value: string) => model.set("unresolved", value), [model]);
  const missing = useMemo(
    () => dependencyEntries(state.report?.missingDependencies ?? []),
    [state.report],
  );
  return (
    <View style={styles.stack} testID="worker-retrieval-panel">
      <Text style={styles.title}>Worker retrieval</Text>
      <Text style={styles.detail}>
        Prepare a small assignment, then refine a query within three rounds. Search uses current
        source access and selected Knowledge. Semantic search must already be enabled.
      </Text>
      {assignmentFields.map(([field, label]) => (
        <AssignmentField
          key={field}
          field={field}
          label={label}
          value={state[field]}
          model={model}
        />
      ))}
      <Button
        size={size}
        variant="outline"
        disabled={
          state.busy ||
          !state.objective.trim() ||
          !state.ownedArea.trim() ||
          !state.evidenceNeeded.trim()
        }
        onPress={start}
      >
        Prepare assignment
      </Button>
      {state.report ? (
        <>
          <Text style={styles.detail}>
            {state.report.rounds.length} / {state.report.limits.rounds} rounds ·{" "}
            {state.report.results.length} / {state.report.limits.results} passages
          </Text>
          <FormTextInput
            initialValue={state.query}
            onChangeText={setQuery}
            accessibilityLabel="Refined retrieval query"
            placeholder="Narrow query"
            maxLength={200}
          />
          <View style={styles.actions}>
            {channels.map((channel) => (
              <ChannelButton
                key={channel}
                channel={channel}
                selected={state.channels.includes(channel)}
                model={model}
                busy={state.busy}
                size={size}
              />
            ))}
          </View>
          <Button
            size={size}
            variant="outline"
            disabled={
              state.busy ||
              state.report.limitReached ||
              !state.query.trim() ||
              !state.channels.length
            }
            onPress={round}
          >
            Retrieve next round
          </Button>
          {state.report.limitReached ? (
            <Text style={styles.detail}>
              Retrieval limit reached. Name the exact missing dependency for the assignment owner.
            </Text>
          ) : null}
          {state.report.results.map((item) => (
            <PassageRow
              key={retrievalResultKey(item)}
              item={item}
              selected={state.selected.includes(retrievalResultKey(item))}
              model={model}
              busy={state.busy}
              size={size}
            />
          ))}
          {missing.map(({ item, key }) => (
            <Text key={key} style={styles.detail}>
              Missing: {item.requirement}. {item.reason}
            </Text>
          ))}
          <FormTextInput
            initialValue={state.unresolved}
            onChangeText={setUnresolved}
            accessibilityLabel="Exact unresolved dependencies"
            placeholder="Exact unresolved dependencies, one per line"
            multiline
            maxLength={6000}
          />
          <Button size={size} disabled={state.busy || !state.selected.length} onPress={useEvidence}>
            Add selected evidence to request
          </Button>
        </>
      ) : null}
      {state.error ? (
        <Text style={styles.detail} accessibilityLiveRegion="polite">
          {state.error}. Check access or prepare the assignment again.
        </Text>
      ) : null}
    </View>
  );
}
export function WorkerRetrieval(props: {
  scope: TaskContextScope;
  client: WorkerRetrievalClient | null;
  active: boolean;
  onUse(selection: DesignContextSelection): Promise<void>;
}) {
  return (
    <ScopedWorkerRetrieval
      key={[props.scope.projectId, props.scope.workspaceId, props.scope.agentId].join(":")}
      {...props}
    />
  );
}
function ScopedWorkerRetrieval(props: Parameters<typeof WorkerRetrieval>[0]) {
  const [model] = useState(() => openWorkerRetrieval(props.scope, props.client));
  useEffect(() => {
    model.configure(props.client, props.active);
    return () => model.close();
  }, [model, props.client, props.active]);
  return <WorkerRetrievalPanel model={model} onUse={props.onUse} />;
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
