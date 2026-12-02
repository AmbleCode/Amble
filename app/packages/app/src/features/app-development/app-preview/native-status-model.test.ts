import { describe, expect, it } from "vitest";
import {
  NativePreviewDiagnosticCodeSchema,
  NativePreviewPhaseSchema,
} from "@getpaseo/protocol/native-preview-control";
import {
  appendObservedPhase,
  formatElapsed,
  isNativeBusyPhase,
  MAX_OBSERVED_PHASES,
  nativeDiagnosticRemediation,
  nativeDiagnosticTitle,
  nativeLaunchHeadline,
  nativePhasePresentation,
  nativeReadinessSummary,
  nativeRequirementPresentation,
} from "./native-status-model";

describe("native status model", () => {
  it("keeps unreadable readiness unavailable rather than missing or unsupported", () => {
    const requirement = {
      id: "flutter-package-state",
      label: "Flutter packages",
      status: "unknown" as const,
      detail: "Installed package state is unavailable.",
    };
    expect(nativeRequirementPresentation(requirement)).toEqual({
      status: "Unavailable",
      tone: "warning",
    });
    expect(nativeReadinessSummary([requirement])).toMatchObject({ blocking: 1, tone: "warning" });
  });
  it("gives every protocol phase a readable label", () => {
    for (const phase of NativePreviewPhaseSchema.options) {
      const presentation = nativePhasePresentation(phase);
      expect(presentation.label).not.toBe(phase);
      expect(presentation.description.length).toBeGreaterThan(0);
    }
    expect(isNativeBusyPhase("building")).toBe(true);
    expect(isNativeBusyPhase("reconnecting")).toBe(true);
    expect(isNativeBusyPhase("launched")).toBe(false);
    expect(isNativeBusyPhase("failed")).toBe(false);
    expect(isNativeBusyPhase(undefined)).toBe(false);
  });

  it("records observed busy phases and starts a new list after the app is reached", () => {
    let observed = appendObservedPhase([], "preparing");
    observed = appendObservedPhase(observed, "preparing");
    observed = appendObservedPhase(observed, "building");
    expect(observed).toEqual([
      { phase: "preparing", seq: 1 },
      { phase: "building", seq: 2 },
    ]);
    observed = appendObservedPhase(observed, "launched");
    expect(observed).toEqual([]);
    observed = appendObservedPhase(observed, "reconnecting");
    expect(observed).toEqual([{ phase: "reconnecting", seq: 1 }]);
    observed = appendObservedPhase(observed, "failed");
    expect(observed).toEqual([]);
    expect(appendObservedPhase(observed, "stopped")).toBe(observed);
    expect(appendObservedPhase(observed, undefined)).toBe(observed);
  });

  it("bounds a long run of alternating phases", () => {
    let observed: ReturnType<typeof appendObservedPhase> = [];
    for (let index = 0; index < 20; index++)
      observed = appendObservedPhase(observed, index % 2 ? "reconnecting" : "building");
    expect(observed).toHaveLength(MAX_OBSERVED_PHASES);
    expect(observed.at(-1)).toEqual({ phase: "reconnecting", seq: 20 });
    expect(new Set(observed.map((item) => item.seq)).size).toBe(MAX_OBSERVED_PHASES);
  });

  it("does not report readiness when the host reports no requirements", () => {
    expect(nativeReadinessSummary([])).toMatchObject({ label: "None reported", tone: "muted" });
  });

  it("distinguishes a launched app from a connected viewer", () => {
    expect(nativePhasePresentation("launched").label).toBe("Launched");
    expect(nativePhasePresentation("connected").label).toBe("Viewer connected");
  });

  it("formats elapsed time without negative values", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(65_400)).toBe("1:05");
    expect(formatElapsed(-1)).toBe("0:00");
  });

  it("separates blocking requirements from the emulator Amble creates at start", () => {
    const requirements = [
      { id: "jdk", label: "JDK", status: "ready" as const, detail: "" },
      { id: "android-target", label: "Emulator", status: "missing" as const, detail: "" },
    ];
    expect(nativeRequirementPresentation(requirements[1]!)).toEqual({
      status: "Created at start",
      tone: "muted",
    });
    expect(nativeReadinessSummary(requirements)).toMatchObject({ blocking: 0, label: "All ready" });
    const blocked = nativeReadinessSummary([
      ...requirements,
      { id: "sdk", label: "SDK", status: "missing", detail: "" },
      { id: "host", label: "macOS", status: "unsupported", detail: "" },
    ]);
    expect(blocked).toMatchObject({ blocking: 2, label: "2 need attention", tone: "error" });
  });

  it("titles every diagnostic code and keeps the existing remediation", () => {
    for (const code of NativePreviewDiagnosticCodeSchema.options) {
      expect(nativeDiagnosticTitle(code).length).toBeGreaterThan(0);
      expect(nativeDiagnosticRemediation(code)).toMatch(/\.$/);
    }
    expect(nativeDiagnosticTitle("NATIVE_IOS_BUILD_FAILED")).toBe("Build failed");
    expect(nativeDiagnosticTitle("NATIVE_TARGET_DENIED")).toBe("Not available for this project");
    expect(nativeDiagnosticRemediation("NATIVE_PREVIEW_BUSY")).toContain("then refresh");
    expect(nativeDiagnosticTitle("NATIVE_PREVIEW_PREPARATION_REQUIRED")).toBe(
      "Native project setup changed",
    );
    expect(nativeDiagnosticRemediation("NATIVE_PREVIEW_PREPARATION_REQUIRED")).toContain(
      "Review native project setup",
    );
  });

  it("describes idle launch states without claiming readiness that is absent", () => {
    const base = { inspecting: false, available: true, projectSetup: false, failed: false };
    expect(nativeLaunchHeadline({ ...base, targetCount: 1 }).title).toBe("Ready to start");
    expect(nativeLaunchHeadline({ ...base, targetCount: 1, available: false }).title).toBe(
      "Finish setup to start",
    );
    expect(nativeLaunchHeadline({ ...base, targetCount: 0, projectSetup: true }).title).toBe(
      "Prepare the native project",
    );
    expect(nativeLaunchHeadline({ ...base, targetCount: 0, failed: true }).title).toBe(
      "Native preview could not start",
    );
    expect(nativeLaunchHeadline({ ...base, targetCount: 0, failed: false }).title).toBe(
      "No simulator available",
    );
    expect(nativeLaunchHeadline({ ...base, targetCount: 0, failed: true }).description).toContain(
      "names the cause",
    );
  });
});
