import type {
  SkillEffectivenessInput,
  SkillEffectivenessResult,
  SkillComparisonPreview,
} from "@getpaseo/protocol/skill-effectiveness";
export type SkillVersion = SkillComparisonPreview["baseline"];
export type SkillOutcomeView = Extract<
  SkillEffectivenessResult,
  { type: "outcomes" }
>["outcomes"][number];
export type SkillVersionComparison = Extract<SkillEffectivenessResult, { type: "comparison" }>;
export type SkillEffectivenessRequest = SkillEffectivenessInput;
export interface SkillEffectivenessPort {
  execute(input: SkillEffectivenessRequest): Promise<SkillEffectivenessResult>;
}
export interface SkillEvaluationSource {
  id: string;
  label: string;
  provider: string;
  model: string | null;
}
export function openSkillEffectiveness(scopeKey: string) {
  let state = {
    active: false,
    available: false,
    busy: false,
    loaded: false,
    runIdDraft: "",
    outcomes: [] as SkillOutcomeView[],
    comparison: null as SkillVersionComparison | null,
    preview: null as SkillComparisonPreview | null,
    evaluationAgentId: null as string | null,
    sources: [] as SkillEvaluationSource[],
    baseline: null as SkillVersion | null,
    candidate: null as SkillVersion | null,
    error: null as string | null,
  };
  let port: SkillEffectivenessPort | null = null;
  let generation = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  const run = async (request: SkillEffectivenessRequest) => {
    if (!port || !state.active || state.busy) return;
    const owned = ++generation;
    publish({ busy: true, error: null });
    try {
      const result = await port.execute(request);
      if (owned !== generation || !state.active) return;
      if (result.type === "outcomes") publish({ outcomes: result.outcomes, loaded: true });
      else if (result.type === "recorded")
        publish({
          outcomes: [
            ...state.outcomes.filter((row) => row.id !== result.outcome.id),
            { ...result.outcome, freshness: "current", withdrawn: false },
          ],
        });
      else if (result.type === "comparison-preview") publish({ preview: result, comparison: null });
      else publish({ comparison: result, preview: null });
    } catch (error) {
      if (owned === generation && state.active)
        publish({
          error:
            error instanceof Error && /^SKILL_EFFECTIVENESS_[A-Z_]+$/.test(error.message)
              ? error.message
              : "SKILL_EFFECTIVENESS_UNAVAILABLE",
        });
    } finally {
      if (owned === generation) publish({ busy: false });
    }
  };
  return {
    scopeKey,
    getState: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    configure(next: { port: SkillEffectivenessPort | null; active: boolean }) {
      if (next.port === port && next.active === state.active) return;
      generation++;
      port = next.port;
      publish({
        active: next.active,
        available: !!port,
        busy: false,
        loaded: false,
        outcomes: [],
        comparison: null,
        preview: null,
      });
    },
    selectBaseline(baseline: SkillVersion | null) {
      generation++;
      publish({ baseline, comparison: null, preview: null, busy: false });
    },
    selectCandidate(candidate: SkillVersion | null) {
      generation++;
      publish({ candidate, comparison: null, preview: null, busy: false });
    },
    setRunIdDraft(runIdDraft: string) {
      publish({ runIdDraft });
    },
    load: () => run({ action: "list" }),
    record: (runId: string, skill: SkillVersion) => run({ action: "record", runId, skill }),
    setSources(sources: SkillEvaluationSource[]) {
      if (JSON.stringify(state.sources) === JSON.stringify(sources)) return;
      const selected = sources.find((row) => row.id === state.evaluationAgentId);
      const previous = state.sources.find((row) => row.id === state.evaluationAgentId);
      if (JSON.stringify(selected) !== JSON.stringify(previous)) {
        generation++;
        publish({ sources, preview: null, comparison: null, busy: false });
      } else publish({ sources });
    },
    selectEvaluationAgent(evaluationAgentId: string | null) {
      generation++;
      publish({ evaluationAgentId, preview: null, comparison: null, busy: false });
    },
    previewComparison: () =>
      state.baseline &&
      state.candidate &&
      state.evaluationAgentId &&
      state.sources.some((row) => row.id === state.evaluationAgentId)
        ? run({
            action: "previewComparison",
            baseline: state.baseline,
            candidate: state.candidate,
            evaluationAgentId: state.evaluationAgentId,
          })
        : Promise.resolve(),
    compare: () =>
      state.preview && state.baseline && state.candidate && state.evaluationAgentId
        ? run({
            action: "compare",
            baseline: state.baseline,
            candidate: state.candidate,
            evaluationAgentId: state.evaluationAgentId,
            expectedPreviewId: state.preview.previewId,
          })
        : Promise.resolve(),
  };
}
export type SkillEffectivenessModel = ReturnType<typeof openSkillEffectiveness>;
