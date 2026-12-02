import { useCallback, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { SkillEffectivenessModel, SkillVersion } from "./model";
const key = (skill: SkillVersion) => JSON.stringify([skill.id, skill.version, skill.digest]);
const unavailableMessage = (needsUpdate: boolean) =>
  needsUpdate
    ? "Skill outcome evidence is unavailable on this computer. Update Amble to use it."
    : "Skill outcome evidence is unavailable. Connect to this computer to read it.";
export function SkillEffectivenessPanel({
  model,
  versions,
  runId,
  currentSkill,
  needsUpdate = false,
}: {
  /** The computer has answered and cannot record skill outcomes. */
  needsUpdate?: boolean;
  model: SkillEffectivenessModel;
  versions: { skill: SkillVersion; label: string }[];
  runId?: string;
  currentSkill?: SkillVersion;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const knownVersions = useMemo(
    () => [
      ...new Map(
        [
          ...versions,
          ...state.outcomes.map((row) => ({
            skill: row.skill,
            label: `${row.skill.id} · ${row.skill.version}`,
          })),
        ].map((item) => [key(item.skill), item]),
      ).values(),
    ],
    [versions, state.outcomes],
  );
  const options = knownVersions.map((item) => ({
    id: key(item.skill),
    value: key(item.skill),
    label: item.label,
  }));
  const disabled = controlsDisabled(state);
  const selectBaseline = useCallback(
    (id: string) =>
      model.selectBaseline(knownVersions.find((row) => key(row.skill) === id)?.skill ?? null),
    [model, knownVersions],
  );
  const selectCandidate = useCallback(
    (id: string) =>
      model.selectCandidate(knownVersions.find((row) => key(row.skill) === id)?.skill ?? null),
    [model, knownVersions],
  );
  return (
    <View style={styles.container} testID="skill-effectiveness">
      <Text style={styles.heading}>Skill effectiveness</Text>
      {!state.available ? (
        <Text style={styles.body}>{unavailableMessage(needsUpdate)}</Text>
      ) : (
        <>
          <View style={styles.actions}>
            <Button size={size} variant="outline" disabled={disabled} onPress={model.load}>
              Refresh outcome evidence
            </Button>
          </View>
          {currentSkill && (
            <RecordRun
              model={model}
              state={state}
              currentSkill={currentSkill}
              runId={runId}
              disabled={disabled}
              size={size}
            />
          )}
          {state.loaded && !state.outcomes.length && (
            <Text style={styles.body}>No observed outcomes for this project.</Text>
          )}
          {state.outcomes.map((row) => (
            <OutcomeRow key={row.id} row={row} />
          ))}
          <SelectField
            label="Baseline skill version"
            value={state.baseline ? key(state.baseline) : null}
            selectedDisplay={
              options.find((row) => row.id === (state.baseline ? key(state.baseline) : "")) ?? null
            }
            options={options}
            onChange={selectBaseline}
            placeholder="Choose baseline"
            emptyText="No immutable versions"
            size={size}
            disabled={disabled}
          />
          <SelectField
            label="Candidate skill version"
            value={state.candidate ? key(state.candidate) : null}
            selectedDisplay={
              options.find((row) => row.id === (state.candidate ? key(state.candidate) : "")) ??
              null
            }
            options={options}
            onChange={selectCandidate}
            placeholder="Choose candidate"
            emptyText="No immutable versions"
            size={size}
            disabled={disabled}
          />
          <SelectField
            label="Evaluation source conversation"
            value={state.evaluationAgentId}
            selectedDisplay={
              state.sources
                .map((row) => ({
                  id: row.id,
                  value: row.id,
                  label: `${row.label} · ${row.provider} / ${row.model ?? "model unavailable"}`,
                }))
                .find((row) => row.id === state.evaluationAgentId) ?? null
            }
            options={state.sources.map((row) => ({
              id: row.id,
              value: row.id,
              label: `${row.label} · ${row.provider} / ${row.model ?? "model unavailable"}`,
            }))}
            onChange={model.selectEvaluationAgent}
            placeholder="Choose a project conversation"
            emptyText="No project conversations"
            size={size}
            disabled={disabled}
          />
          <Button
            size={size}
            variant="outline"
            disabled={disabled || !canPreviewComparison(state)}
            onPress={model.previewComparison}
          >
            Preview version comparison
          </Button>
          {state.preview && (
            <View style={styles.row}>
              <Text style={styles.heading}>Review comparison</Text>
              <Text style={styles.body}>
                {state.preview.source.provider} / {state.preview.source.model}
                {state.preview.source.thinkingOptionId
                  ? ` · ${state.preview.source.thinkingOptionId}`
                  : ""}
              </Text>
              <Text style={styles.body}>
                Baseline profile: {JSON.stringify(state.preview.profiles.baseline)}
              </Text>
              <Text style={styles.body}>
                Candidate profile: {JSON.stringify(state.preview.profiles.candidate)}
              </Text>
              <Text style={styles.body}>
                Profile digests: {state.preview.profiles.baselineDigest} /{" "}
                {state.preview.profiles.candidateDigest}
              </Text>
              <Text style={styles.body}>
                Limits: {state.preview.limits.maxTotalModelCalls} model calls ·{" "}
                {state.preview.limits.maxRunMs / 1000} seconds. Cost limit:{" "}
                {state.preview.limits.maxCostUsd === null
                  ? "unavailable; provider charges may apply"
                  : `$${state.preview.limits.maxCostUsd}`}
                . Existing project experiment consent is enabled.
              </Text>
              <Text style={styles.body}>
                Safe benchmark: {state.preview.benchmark.id}@{state.preview.benchmark.revision}.
                Preview has made no model calls.
              </Text>
              <Button size={size} disabled={disabled} onPress={model.compare}>
                Run reviewed comparison
              </Button>
            </View>
          )}
          <Text style={styles.body}>
            The existing evaluator admits supported safe tasks and budgets. Comparison does not
            publish a version or establish a causal improvement.
          </Text>
          {state.comparison && (
            <View style={styles.row}>
              <Text style={styles.heading}>Comparison: {state.comparison.status}</Text>
              <Text style={styles.body}>
                Frozen inputs: {state.comparison.freezeId} · {state.comparison.benchmark.id}@
                {state.comparison.benchmark.revision}
              </Text>
              <Text style={styles.body}>
                {state.comparison.identity.provider} / {state.comparison.identity.model} ·{" "}
                {state.comparison.identity.measurement}
              </Text>
              <Text style={styles.body}>
                Paired held-out cases: {state.comparison.pairedHeldOutCases} · Failures:{" "}
                {state.comparison.failures}
              </Text>
              <Text style={styles.body}>
                Baseline correct: {state.comparison.baselineSummary.correct}/
                {state.comparison.baselineSummary.count} · Candidate correct:{" "}
                {state.comparison.candidateSummary.correct}/
                {state.comparison.candidateSummary.count}
              </Text>
              <Text style={styles.body}>
                Accounting: {state.comparison.accountingComplete ? "complete" : "incomplete"} ·
                Cost: {state.comparison.totalUsage.costUsd ?? "unavailable"} · No proven quality
                gain.
              </Text>
            </View>
          )}
        </>
      )}
      {state.error && (
        <Text style={styles.body} accessibilityRole="alert">
          {state.error}
        </Text>
      )}
    </View>
  );
}
function controlsDisabled(state: ReturnType<SkillEffectivenessModel["getState"]>) {
  return !state.active || !state.available || state.busy;
}
function canPreviewComparison(state: ReturnType<SkillEffectivenessModel["getState"]>) {
  return (
    !!state.baseline &&
    !!state.candidate &&
    !!state.evaluationAgentId &&
    key(state.baseline) !== key(state.candidate)
  );
}
function hasControlCharacter(value: string) {
  return Array.from(value).some(
    (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  );
}
function RecordRun({
  model,
  state,
  currentSkill,
  runId,
  disabled,
  size,
}: {
  model: SkillEffectivenessModel;
  state: ReturnType<SkillEffectivenessModel["getState"]>;
  currentSkill: SkillVersion;
  runId?: string;
  disabled: boolean;
  size: "sm" | "md";
}) {
  const selectedRunId = runId ?? state.runIdDraft.trim();
  const record = useCallback(() => {
    void model.record(selectedRunId, currentSkill);
  }, [model, selectedRunId, currentSkill]);
  return (
    <View style={styles.row}>
      <Text style={styles.body}>
        Record evidence for {currentSkill.id} · {currentSkill.version} · {currentSkill.digest}
      </Text>
      {!runId && (
        <Field label="Run ID">
          <FormTextInput
            accessibilityLabel="Run ID"
            initialValue={state.runIdDraft}
            onChangeText={model.setRunIdDraft}
            size={size}
            maxLength={200}
            editable={!disabled}
          />
        </Field>
      )}
      {!runId && (
        <Text style={styles.body}>Use the run ID shown in Review result &gt; Run evidence.</Text>
      )}
      {runId && (
        <Text style={styles.body} selectable>
          Run ID: {runId}
        </Text>
      )}
      <Button
        size={size}
        variant="outline"
        disabled={
          disabled ||
          !selectedRunId ||
          selectedRunId.length > 200 ||
          hasControlCharacter(selectedRunId)
        }
        onPress={record}
      >
        Record run evidence
      </Button>
    </View>
  );
}
function OutcomeRow({
  row,
}: {
  row: ReturnType<SkillEffectivenessModel["getState"]>["outcomes"][number];
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.heading}>
        {row.skill.id} · {row.skill.version}
      </Text>
      <Text style={styles.body}>Digest: {row.skill.digest}</Text>
      <Text style={styles.body}>
        {row.observation.taskCategory} · {row.observation.provider} / {row.observation.model} ·{" "}
        {row.freshness}
        {row.withdrawn ? " · withdrawn" : ""}
      </Text>
      {row.freshness === "unavailable" && (
        <Text style={styles.body}>
          Current run and check evidence is unavailable. These are the recorded historical
          measurements.
        </Text>
      )}
      <Text style={styles.body}>
        Selected: {row.observation.selected ? "yes" : "no"} · Loaded:{" "}
        {row.observation.loaded ? "yes" : "unobserved"} · Observed use:{" "}
        {row.observation.observedUse ? "yes" : "unobserved"}
      </Text>
      <Text style={styles.body}>
        Corrections: {row.observation.corrections ?? "unavailable"} · Usage coverage:{" "}
        {row.observation.usage.coverage} · Input tokens:{" "}
        {row.observation.usage.inputTokens ?? "unavailable"} · Cost:{" "}
        {row.observation.usage.costUsd ?? "unavailable"}
      </Text>
      <Text style={styles.body}>
        Verification:{" "}
        {row.observation.verification.length
          ? row.observation.verification
              .map((receipt) => `${receipt.receiptId}: ${receipt.status}`)
              .join(", ")
          : "unavailable"}
      </Text>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[3] },
  row: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.base, fontWeight: "600" },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
