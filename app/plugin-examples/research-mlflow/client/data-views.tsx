import { useCallback } from "react";
import { Text, View } from "react-native";
import type { Run } from "../shared/contracts";
import { Action, Choice, type Styles } from "./controls";

export function Experiments({
  items,
  page,
  next,
  selected,
  busy,
  styles,
  onChoose,
  onPage,
}: {
  items?: { id: string; name: string }[];
  page?: string;
  next?: string;
  selected: string;
  busy: boolean;
  styles: Styles;
  onChoose(id: string, name: string): void;
  onPage(page?: string): void;
}) {
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>Experiments · up to 50 per page</Text>
      {items?.length === 0 ? (
        <Text style={styles.text}>No active experiments on this page.</Text>
      ) : null}
      {items?.map((item) => (
        <Choice
          key={item.id}
          id={item.id}
          name={item.name}
          selected={item.id === selected}
          disabled={busy}
          onChoose={onChoose}
          styles={styles}
        />
      ))}
      <View style={styles.row}>
        {page ? (
          <Action styles={styles} label="First experiments page" disabled={busy} onPress={onPage} />
        ) : null}
        {next ? (
          <Action
            styles={styles}
            label="Next experiments page"
            disabled={busy}
            onPress={onPage}
            value={next}
          />
        ) : null}
      </View>
    </View>
  );
}

export function Runs({
  items,
  name,
  page,
  next,
  selected,
  busy,
  styles,
  onChoose,
  onPage,
  onClear,
}: {
  items?: Run[];
  name: string;
  page?: string;
  next?: string;
  selected: string[];
  busy: boolean;
  styles: Styles;
  onChoose(id: string): void;
  onPage(page?: string): void;
  onClear(): void;
}) {
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>{name} · Runs</Text>
      <Text style={styles.detail}>25 per page · select up to four runs to compare.</Text>
      {items?.length === 0 ? <Text style={styles.text}>No active runs on this page.</Text> : null}
      {items?.map((run) => (
        <Choice
          key={run.id}
          id={run.id}
          name={run.name}
          detail={`${run.status} · ${run.id}`}
          checkbox
          selected={selected.includes(run.id)}
          disabled={busy || (!selected.includes(run.id) && selected.length >= 4)}
          onChoose={onChoose}
          styles={styles}
        />
      ))}
      <View style={styles.row}>
        {page ? (
          <Action styles={styles} label="First runs page" disabled={busy} onPress={onPage} />
        ) : null}
        {next ? (
          <Action
            styles={styles}
            label="Next runs page"
            disabled={busy}
            onPress={onPage}
            value={next}
          />
        ) : null}
        {selected.length ? (
          <Action styles={styles} label="Clear comparison" disabled={busy} onPress={onClear} />
        ) : null}
      </View>
    </View>
  );
}

export interface HistorySelection {
  runId: string;
  key: string;
  page?: string;
}
export function History({
  selection,
  metrics,
  next,
  busy,
  styles,
  onPage,
}: {
  selection: HistorySelection;
  metrics: Run["metrics"];
  next?: string;
  busy: boolean;
  styles: Styles;
  onPage(page?: string): void;
}) {
  // MLflow can return repeated step/timestamp pairs; a local occurrence count preserves distinct points.
  const occurrences = new Map<string, number>();
  const points = metrics.map((point) => {
    const base = JSON.stringify(point),
      count = occurrences.get(base) ?? 0;
    occurrences.set(base, count + 1);
    return { point, id: `${base}:${count}` };
  });
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>History: {selection.key}</Text>
      <Text style={styles.detail}>
        Run {selection.runId} · up to 100 points per page · no downsampling.
      </Text>
      {points.length === 0 ? <Text style={styles.text}>No metric points on this page.</Text> : null}
      {points.map(({ point, id }) => (
        <Text key={id} style={styles.text}>
          Step {point.step}: {point.value} · {new Date(point.timestamp).toISOString()}
        </Text>
      ))}
      <View style={styles.row}>
        {selection.page ? (
          <Action styles={styles} label="First history page" disabled={busy} onPress={onPage} />
        ) : null}
        {next ? (
          <Action
            styles={styles}
            label="Next history page"
            disabled={busy}
            onPress={onPage}
            value={next}
          />
        ) : null}
      </View>
    </View>
  );
}

function MetricCell({
  run,
  metricKey,
  styles,
  onHistory,
}: {
  run: Run;
  metricKey: string;
  styles: Styles;
  onHistory(runId: string, key: string): void;
}) {
  const point = run.metrics.find((m) => m.key === metricKey);
  const open = useCallback(() => onHistory(run.id, metricKey), [onHistory, run.id, metricKey]);
  return (
    <Action
      styles={styles}
      accessibilityLabel={`History ${metricKey} for ${run.name}`}
      label={`${run.name}: ${point?.value ?? "—"}${point ? " · View history" : ""}`}
      disabled={!point}
      onPress={open}
    />
  );
}

export function Comparison({
  runs,
  compact,
  styles,
  onHistory,
}: {
  runs: Run[];
  compact: boolean;
  styles: Styles;
  onHistory(runId: string, key: string): void;
}) {
  const params = [...new Set(runs.flatMap((r) => r.params.map((p) => p.key)))].sort();
  const metrics = [...new Set(runs.flatMap((r) => r.metrics.map((m) => m.key)))].sort();
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>Run comparison</Text>
      {!params.length && !metrics.length ? (
        <Text style={styles.text}>Selected runs have no parameters or metrics.</Text>
      ) : null}
      {params.map((key) => (
        <View key={`p:${key}`} style={styles.group}>
          <Text style={styles.heading}>Parameter: {key}</Text>
          <View style={compact ? styles.group : styles.row}>
            {runs.map((r) => (
              <Text key={r.id} style={styles.cell}>
                {r.name}: {r.params.find((p) => p.key === key)?.value ?? "—"}
              </Text>
            ))}
          </View>
        </View>
      ))}
      {metrics.map((key) => (
        <View key={`m:${key}`} style={styles.group}>
          <Text style={styles.heading}>Metric: {key}</Text>
          <View style={compact ? styles.group : styles.row}>
            {runs.map((run) => (
              <MetricCell
                key={run.id}
                run={run}
                metricKey={key}
                styles={styles}
                onHistory={onHistory}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
