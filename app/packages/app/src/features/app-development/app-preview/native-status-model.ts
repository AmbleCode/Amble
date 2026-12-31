import type {
  NativePreviewDiagnosticCode,
  NativePreviewRequirement,
  NativePreviewState,
} from "@getpaseo/protocol/native-preview-control";

/** Presentation tone shared by native preview status icons, badges and readiness rows. */
export type NativeStatusTone = "busy" | "success" | "warning" | "error" | "muted";

export type NativePreviewPhase = NativePreviewState["phase"];

export interface NativePhasePresentation {
  label: string;
  description: string;
  tone: NativeStatusTone;
}

const PHASES: Record<NativePreviewPhase, NativePhasePresentation> = {
  preparing: {
    label: "Preparing",
    description: "Checking the project and reserving a simulator",
    tone: "busy",
  },
  downloading: {
    label: "Downloading",
    description: "Downloading components the build needs",
    tone: "busy",
  },
  building: { label: "Building", description: "Compiling the native app", tone: "busy" },
  booting: { label: "Starting simulator", description: "Booting the simulator", tone: "busy" },
  installing: {
    label: "Installing",
    description: "Installing the app on the simulator",
    tone: "busy",
  },
  launching: { label: "Opening app", description: "Launching the app", tone: "busy" },
  // Launched is the host lifecycle result; it does not prove the app is healthy.
  launched: {
    label: "Launched",
    description: "The host opened the app on the simulator",
    tone: "success",
  },
  connected: {
    label: "Viewer connected",
    description: "The simulator stream is connected",
    tone: "success",
  },
  reconnecting: {
    label: "Reconnecting",
    description: "Restoring the simulator connection",
    tone: "busy",
  },
  stopped: { label: "Stopped", description: "The app is not running", tone: "muted" },
  failed: { label: "Failed", description: "The app could not start", tone: "error" },
};

export function nativePhasePresentation(phase: NativePreviewPhase): NativePhasePresentation {
  return PHASES[phase];
}

export function isNativeBusyPhase(phase: NativePreviewPhase | undefined): boolean {
  return phase !== undefined && PHASES[phase].tone === "busy";
}

export const MAX_OBSERVED_PHASES = 8;

/** One observed host phase. `seq` keeps recurring phases distinct within an attempt. */
export interface ObservedPhase {
  phase: NativePreviewPhase;
  seq: number;
}
const NO_PHASES: readonly ObservedPhase[] = [];

/**
 * Records the busy host phases this client actually observed, in order. Polling can miss
 * a short phase, so the list never infers a step the host did not report. Reaching the
 * app (launched/connected) or a terminal phase ends the attempt, so a later reconnect
 * starts a new list instead of reading as a continuation of a completed launch.
 */
export function appendObservedPhase(
  observed: readonly ObservedPhase[],
  phase: NativePreviewPhase | undefined,
): readonly ObservedPhase[] {
  if (phase === undefined) return observed;
  if (!isNativeBusyPhase(phase)) return observed.length ? NO_PHASES : observed;
  const last = observed.at(-1);
  if (last?.phase === phase) return observed;
  return [...observed, { phase, seq: (last?.seq ?? 0) + 1 }].slice(-MAX_OBSERVED_PHASES);
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export interface NativeRequirementPresentation {
  status: string;
  tone: NativeStatusTone;
}

/** Android emulators are created by Amble during Start, so a missing one does not block it. */
export function isDeferredRequirement(item: NativePreviewRequirement): boolean {
  return item.status === "missing" && item.id === "android-target";
}

export function nativeRequirementPresentation(
  item: NativePreviewRequirement,
): NativeRequirementPresentation {
  if (item.status === "ready") return { status: "Ready", tone: "success" };
  if (isDeferredRequirement(item)) return { status: "Created at start", tone: "muted" };
  if (item.status === "unknown") return { status: "Unavailable", tone: "warning" };
  if (item.status === "missing") return { status: "Needs setup", tone: "warning" };
  return { status: "Not supported", tone: "error" };
}

export interface NativeReadinessSummary {
  total: number;
  blocking: number;
  label: string;
  tone: NativeStatusTone;
}

export function nativeReadinessSummary(
  requirements: readonly NativePreviewRequirement[],
): NativeReadinessSummary {
  const blocking = requirements.filter(
    (item) => item.status !== "ready" && !isDeferredRequirement(item),
  ).length;
  const total = requirements.length;
  if (total === 0) return { total, blocking, label: "None reported", tone: "muted" };
  if (blocking === 0) return { total, blocking, label: "All ready", tone: "success" };
  return {
    total,
    blocking,
    label: blocking === 1 ? "1 needs attention" : `${blocking} need attention`,
    tone: requirements.some((item) => item.status === "unsupported") ? "error" : "warning",
  };
}

export function nativeDiagnosticRemediation(code: NativePreviewDiagnosticCode): string {
  if (code === "NATIVE_PREVIEW_PREPARATION_REQUIRED")
    return "Project configuration or dependencies changed. Review native project setup and installed dependencies, then rebuild.";
  if (code === "NATIVE_PREVIEW_BUSY")
    return "Native preview is busy. Close an unused preview or wait for project setup to finish, then refresh.";
  if (code === "NATIVE_IOS_WATCH_ONLY_REQUIRED")
    return "This Watch app does not declare WKWatchOnly. Add WKWatchOnly = YES to the Watch app's Info.plist (watch-only apps), then rebuild.";
  if (code.includes("CLEANUP"))
    return "The last preview did not close cleanly. Press Start to open a fresh Simulator.";
  if (code.includes("CANCEL")) return "The preview was cancelled. Start it again when ready.";
  if (code.includes("BUILD") || code.includes("TOOLCHAIN"))
    return "The native build failed. Check the project setup and retry.";
  if (code.includes("TARGET") || code.includes("DEVICE") || code.includes("LAUNCH"))
    return "The selected simulator target could not launch. Check the target and retry.";
  if (code.includes("UNAVAILABLE") || code.includes("UNSUPPORTED"))
    return "Required native tools are unavailable on this host. Review setup and retry.";
  return "The native preview could not be prepared. Review setup and retry.";
}

/** A short title for a sanitized diagnostic code. The code itself stays visible beside it. */
export function nativeDiagnosticTitle(code: string): string {
  if (code === "NATIVE_PREVIEW_PREPARATION_REQUIRED") return "Native project setup changed";
  if (code === "NATIVE_TARGET_DENIED") return "Not available for this project";
  if (code === "NATIVE_PREVIEW_BUSY") return "Native preview is busy";
  if (code === "NATIVE_PREVIEW_UNAVAILABLE") return "Native preview unavailable";
  if (code === "NATIVE_IOS_WATCH_ONLY_REQUIRED") return "Watch app needs WKWatchOnly";
  if (code.includes("CLEANUP")) return "Cleanup did not finish";
  if (code.includes("CANCEL")) return "Preview cancelled";
  if (code.includes("BUILD") || code.includes("TOOLCHAIN")) return "Build failed";
  if (code.includes("INSTALL")) return "Install failed";
  if (code.includes("TARGET") || code.includes("DEVICE") || code.includes("LAUNCH"))
    return "Simulator could not start";
  if (code.includes("UNAVAILABLE") || code.includes("UNSUPPORTED"))
    return "Native tools unavailable";
  return "Native preview could not start";
}

export interface NativeLaunchHeadline {
  title: string;
  description: string;
  tone: NativeStatusTone;
}

/** The launch page headline for the idle (not running) states. */
export function nativeLaunchHeadline(input: {
  inspecting: boolean;
  targetCount: number;
  available: boolean;
  projectSetup: boolean;
  failed: boolean;
  /** A launch or reconnect is in progress; the progress card carries the phase. */
  launching?: boolean;
}): NativeLaunchHeadline {
  if (input.launching)
    return {
      title: "Starting the app",
      description: "The host computer is preparing the simulator. Progress appears below.",
      tone: "busy",
    };
  if (input.targetCount > 0 && input.available)
    return {
      title: "Ready to start",
      description: "Amble builds the app on the host computer and streams the simulator here.",
      tone: input.failed ? "error" : "success",
    };
  if (input.targetCount > 0)
    return {
      title: "Finish setup to start",
      description: "The host computer needs the items marked below before this app can run.",
      tone: "warning",
    };
  if (input.projectSetup)
    return {
      title: "Prepare the native project",
      description: "This Expo project has no native folder for a platform yet.",
      tone: "warning",
    };
  if (input.inspecting)
    return {
      title: "Checking native preview...",
      description: "Looking for simulators and native tools on the host computer.",
      tone: "busy",
    };
  // A failed inspection is not the same state as "this project has no simulator". Name the
  // failure instead of hiding it behind the empty-inventory title; the card below carries the
  // diagnostic code and its cause.
  if (input.failed)
    return {
      title: "Native preview could not start",
      description: "The issue below names the cause. Resolve it, then refresh.",
      tone: "error",
    };
  return {
    title: "No simulator available",
    description: "Review the setup below, then refresh.",
    tone: "warning",
  };
}
