import { isTestWorkflowId, type TestWorkflowId } from "./catalog";
import { createTestTelemetryRecorder, type RecorderEnvironment } from "./recorder";
import {
  MANUAL_OUTCOMES,
  TEST_CASES,
  type DiagnosticOutcome,
  type ManualOutcome,
  type TestCase,
} from "./schema";

export type TestReportSave = (
  text: string,
  isActive: () => boolean,
) => Promise<"browser" | "shared" | null>;

/** UI intent and export lifetime; no storage, host runtime, provider or transport dependency. */
export function createTestTelemetryModel(environment: RecorderEnvironment, save: TestReportSave) {
  let recorder = createTestTelemetryRecorder(environment);
  let active = false;
  let epoch = 0;
  let exportEpoch = 0;
  let unsubscribeRecorder: (() => void) | undefined;
  let state = {
    capture: recorder.getSnapshot(),
    feature: "NAV-01" as TestWorkflowId,
    case: "happy-path" as TestCase,
    outcome: null as ManualOutcome | null,
    message: "" as string,
    error: "" as string,
    exporting: false,
  };
  const listeners = new Set<() => void>();
  const publish = () => {
    state = { ...state, capture: recorder.getSnapshot() };
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        /* UI subscribers are observational. */
      }
    }
  };
  const invalidateExport = () => {
    exportEpoch++;
    state = { ...state, exporting: false, message: "", error: "" };
  };
  return {
    getSnapshot: () => Object.freeze(state),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    attach() {
      if (active) return () => {};
      active = true;
      const current = ++epoch;
      // StrictMode's replacement lifetime starts off; no capture resumes implicitly.
      if (recorder.getSnapshot().status === "disposed")
        recorder = createTestTelemetryRecorder(environment);
      unsubscribeRecorder = recorder.subscribe(publish);
      publish();
      return () => {
        if (current !== epoch) return;
        active = false;
        epoch++;
        invalidateExport();
        unsubscribeRecorder?.();
        unsubscribeRecorder = undefined;
        recorder.dispose();
        publish();
      };
    },
    start() {
      if (active) {
        invalidateExport();
        recorder.start();
        publish();
      }
    },
    stop() {
      if (active) recorder.stop();
    },
    clear() {
      if (active) {
        invalidateExport();
        recorder.clear();
        publish();
      }
    },
    selectFeature(value: TestWorkflowId) {
      if (active && isTestWorkflowId(value)) {
        state = { ...state, feature: value, error: "" };
        publish();
      }
    },
    selectCase(value: TestCase) {
      if (active && TEST_CASES.includes(value)) {
        state = { ...state, case: value, error: "" };
        publish();
      }
    },
    selectOutcome(value: ManualOutcome) {
      if (active && MANUAL_OUTCOMES.includes(value)) {
        state = { ...state, outcome: value, error: "" };
        publish();
      }
    },
    recordManual() {
      if (!active || recorder.getSnapshot().status !== "recording") return;
      if (!state.outcome) {
        state = { ...state, error: "Choose a manual outcome." };
        publish();
        return;
      }
      const retained = recorder.record({
        kind: "manual",
        feature: state.feature,
        case: state.case,
        outcome: state.outcome,
      });
      state = {
        ...state,
        error: retained ? "" : "Observation not retained. Check the session limits.",
        message: retained ? "Manual observation recorded." : "",
      };
      publish();
    },
    observer: () => recorder.observer(),
    beginDiagnostics() {
      return active ? recorder.beginDiagnostics() : (_outcome: DiagnosticOutcome) => {};
    },
    async exportReport() {
      if (!active || state.exporting) return;
      const report = recorder.exportReport();
      if (!report) {
        state = { ...state, error: "No session to export.", message: "" };
        publish();
        return;
      }
      const current = ++exportEpoch;
      const owner = epoch;
      const isCurrent = () => active && epoch === owner && current === exportEpoch;
      state = { ...state, exporting: true, error: "", message: "" };
      publish();
      try {
        const result = await save(report, isCurrent);
        if (isCurrent())
          state = {
            ...state,
            message:
              result === "browser"
                ? "Download started. Check your device for the file."
                : result === "shared"
                  ? "Share sheet closed. Check the chosen destination."
                  : "Export cancelled.",
          };
      } catch {
        if (isCurrent())
          state = {
            ...state,
            error: "TEST_TELEMETRY_EXPORT_FAILED: Could not export. Your session is retained.",
          };
      } finally {
        if (isCurrent()) {
          state = { ...state, exporting: false };
          publish();
        }
      }
    },
  };
}

export type TestTelemetryModel = ReturnType<typeof createTestTelemetryModel>;

export type DiagnosticsCollectionObserver = () => (outcome: DiagnosticOutcome) => void;
/** Both callback boundaries are contained; instrumentation never changes collection behavior. */
export function beginDiagnosticsObservation(
  observer?: DiagnosticsCollectionObserver,
): (outcome: DiagnosticOutcome) => void {
  let finish: ((outcome: DiagnosticOutcome) => void) | undefined;
  try {
    finish = observer?.();
  } catch {
    /* Preserve the original operation. */
  }
  return (outcome) => {
    try {
      finish?.(outcome);
    } catch {
      /* Preserve the original outcome. */
    }
  };
}
