import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { usePathname } from "expo-router";
import { Button } from "@/components/ui/button";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import { observeClientFrames } from "./client-frames";
import {
  createTestTelemetryModel,
  type DiagnosticsCollectionObserver,
  type TestReportSave,
  type TestTelemetryModel,
} from "./model";
import { TestTelemetryPanel } from "./panel";
import { navigationDestination } from "./schema";
import { TEST_TELEMETRY_LIMITS } from "./recorder";

// Recorder exports contain ASCII enums and finite numbers only; no native TextEncoder is needed.
const saveReport: TestReportSave = (text, isActive) =>
  saveFileToDevice(
    Uint8Array.from(text, (character) => character.charCodeAt(0)),
    "amble-local-test-session.json",
    {
      isActive,
      mimeType: "application/json",
      maximumBytes: TEST_TELEMETRY_LIMITS.bytes,
    },
  );

export interface TestTelemetryDiagnosticsBindings {
  testSessionEntry: ReactNode;
  observeCollection: DiagnosticsCollectionObserver;
}

/** Composed only behind the existing dev/profile or exact private-test version gate. */
export function TestTelemetryDiagnostics({
  diagnosticsVisible,
  children,
}: {
  diagnosticsVisible: boolean;
  children(bindings: TestTelemetryDiagnosticsBindings): ReactNode;
}) {
  const [model] = useState(() =>
    createTestTelemetryModel(
      {
        now: () => performance.now(),
        schedule: (callback, delay) => {
          const timer = setTimeout(callback, delay);
          return () => clearTimeout(timer);
        },
      },
      saveReport,
    ),
  );
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const pathname = usePathname();
  const destination = navigationDestination(pathname);
  const recording = state.capture.status === "recording";
  useEffect(() => model.attach(), [model]);
  useEffect(() => {
    if (recording) model.observer()({ kind: "navigation", feature: "NAV-01", destination });
  }, [model, recording, state.capture.session, destination]);
  useEffect(() => {
    if (!recording) return;
    const record = model.observer();
    if (typeof requestAnimationFrame !== "function" || typeof cancelAnimationFrame !== "function") {
      record({
        kind: "availability",
        feature: "PERF-01",
        source: "client-frame",
        availability: "unavailable",
      });
      return;
    }
    return observeClientFrames(
      {
        request: (callback) => requestAnimationFrame(callback),
        cancel: (id) => cancelAnimationFrame(id),
        visible: () =>
          Platform.OS === "web"
            ? typeof document !== "undefined" && document.visibilityState === "visible"
            : AppState.currentState === "active",
        subscribeVisibility: (changed) => {
          if (Platform.OS === "web" && typeof document !== "undefined") {
            document.addEventListener("visibilitychange", changed);
            return () => document.removeEventListener("visibilitychange", changed);
          }
          const subscription = AppState.addEventListener("change", changed);
          return () => subscription.remove();
        },
      },
      record,
    );
  }, [model, recording, state.capture.session]);
  return children({
    testSessionEntry: diagnosticsVisible ? (
      <TestSessionPresentation model={model} recording={recording} />
    ) : null,
    observeCollection: model.beginDiagnostics,
  });
}

/** Presentation belongs to Diagnostics; capture and manual selections belong to its persistent model. */
function TestSessionPresentation({
  model,
  recording,
}: {
  model: TestTelemetryModel;
  recording: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onPress={() => setVisible(true)}>
        {recording ? "Local test session · Recording" : "Local test session"}
      </Button>
      {visible ? (
        <TestTelemetryPanel visible onClose={() => setVisible(false)} model={model} />
      ) : null}
    </>
  );
}
