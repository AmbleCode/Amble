import type {
  NativePreviewControlRequest,
  NativePreviewControlResponse,
  NativePreviewState,
  NativePreviewTarget,
} from "@getpaseo/protocol/native-preview-control";
import type { StageResult, ValidationStage } from "./matrix.js";

type ControlInput = Omit<NativePreviewControlRequest, "type" | "requestId">;
type ControlResult = NativePreviewControlResponse["payload"]["result"];

/** The one daemon API surface the flow uses: the same control RPC the app calls. */
export interface NativePreviewControlClient {
  nativePreview: {
    control(
      input: ControlInput,
    ): Promise<{ result: ControlResult } | NativePreviewControlResponse["payload"]>;
  };
}

/** Failure codes the preview words as "this cannot run here, and here is what to do". */
const REFUSAL_CODES = new Set<string>([
  "NATIVE_PREVIEW_UNAVAILABLE",
  "NATIVE_PREVIEW_PREPARATION_REQUIRED",
  "NATIVE_IOS_UNSUPPORTED_HOST",
  "NATIVE_IOS_SELECTION_UNAVAILABLE",
  "NATIVE_IOS_SELECTION_AMBIGUOUS",
  "NATIVE_IOS_WATCH_ONLY_REQUIRED",
  "ANDROID_PROVISION_UNSUPPORTED_HOST",
  "IOS_PROCESS_UNSUPPORTED_HOST",
  "IOS_TARGET_UNSUPPORTED_HOST",
  "IOS_XCTEST_UNSUPPORTED_HOST",
]);

export function isRefusalCode(code: string | undefined): boolean {
  return code !== undefined && REFUSAL_CODES.has(code);
}

function resultOf(response: { result: ControlResult } | NativePreviewControlResponse["payload"]) {
  return response.result;
}

export interface InspectOutcome {
  targets: NativePreviewTarget[];
  requirements: Array<{ id: string; label: string; status: string; detail: string }>;
  setupRequired: boolean;
}

export async function inspectProject(
  client: NativePreviewControlClient,
  workspaceId: string,
  options: { includeFlutter: boolean },
): Promise<InspectOutcome> {
  const result = resultOf(
    await client.nativePreview.control({
      workspaceId,
      action: {
        kind: "inspect",
        includeProjectSetup: true,
        includeFlutter: options.includeFlutter,
      },
    }),
  );
  if (!result.ok || !result.inventory) {
    throw new Error(`inspect failed: ${result.ok ? "no inventory" : result.code}`);
  }
  return {
    targets: result.inventory.targets,
    requirements: result.inventory.requirements.map((requirement) => ({
      id: requirement.id,
      label: requirement.label,
      status: requirement.status,
      detail: requirement.detail,
    })),
    setupRequired: result.inventory.setupRequired,
  };
}

export interface Selection {
  targetId: string;
  variant?: string;
  scheme?: string;
}

/** Pick the debug variant and the scheme that best names the project, deterministically. */
export function chooseSelection(
  targets: NativePreviewTarget[],
  platform: "android" | "ios",
  projectHint: string,
): { selection?: Selection; reason?: string } {
  const candidates = targets.filter((target) => target.platform === platform);
  if (candidates.length === 0) {
    return { reason: `The preview found no ${platform} target in this project.` };
  }
  // Prefer a standard phone simulator over device types the host may only half support.
  const target =
    (platform === "ios"
      ? candidates.find((entry) => /iPhone 17 \//u.test(entry.label))
      : undefined) ?? candidates[0];
  const debugVariants = target.variants.filter((variant) => /debug$/iu.test(variant));
  const variant = debugVariants.find((value) => value === "debug") ?? debugVariants[0];
  const hint = projectHint.toLowerCase();
  const scheme =
    target.schemes.find((value) => value.toLowerCase() === hint) ??
    target.schemes.find((value) => value.toLowerCase().includes(hint)) ??
    target.schemes[0];
  return {
    selection: {
      targetId: target.id,
      ...(platform === "android" && variant ? { variant } : {}),
      ...(platform === "ios" && scheme ? { scheme } : {}),
    },
  };
}

const TIMELINE_STAGE: Partial<Record<string, ValidationStage>> = {
  build: "build",
  boot: "boot",
  install: "install",
  launch: "launch",
  "first-frame": "first-frame",
};

export interface LaunchOutcome {
  stages: StageResult[];
  state?: NativePreviewState;
  failureCode?: string;
}

function timelineSteps(state: NativePreviewState | undefined) {
  const attempt = state?.buildTimeline?.current ?? state?.buildTimeline?.previous;
  return attempt?.steps ?? [];
}

/** Turns the preview's own build timeline into the build/boot/install/launch stages. */
export function stagesFromTimeline(state: NativePreviewState | undefined): StageResult[] {
  const out: StageResult[] = [];
  for (const step of timelineSteps(state)) {
    const stage = TIMELINE_STAGE[step.step];
    if (!stage) continue;
    out.push({
      stage,
      status:
        step.status === "succeeded"
          ? "pass"
          : step.status === "failed"
            ? "fail"
            : step.status === "skipped"
              ? "not-applicable"
              : "not-reached",
      ...(step.durationMs === undefined ? {} : { ms: step.durationMs }),
      ...(step.status === "skipped"
        ? { detail: `skipped by the preview: ${step.reason ?? "no reason recorded"}` }
        : {}),
    });
  }
  return out;
}

function issueText(state: NativePreviewState | undefined): string {
  const issues = state?.buildDiagnostics?.issues ?? [];
  return issues
    .filter((issue) => issue.severity === "error")
    .slice(0, 8)
    .map(
      (issue) =>
        `${issue.message}${issue.location ? ` (${issue.location.path}${issue.location.line ? `:${issue.location.line}` : ""})` : ""}`,
    )
    .join("; ");
}

function startAction(input: { selection: Selection; includeFlutter: boolean }) {
  return {
    kind: "start" as const,
    targetId: input.selection.targetId,
    ...(input.selection.variant ? { variant: input.selection.variant } : {}),
    ...(input.selection.scheme ? { scheme: input.selection.scheme } : {}),
    ...(input.includeFlutter ? { includeFlutter: true } : {}),
  };
}

export async function launchAndWait(
  client: NativePreviewControlClient,
  input: {
    workspaceId: string;
    selection: Selection;
    includeFlutter: boolean;
    waitMs: number;
    pollMs: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    onPhase?: (phase: string) => void;
  },
): Promise<LaunchOutcome> {
  const now = input.now ?? Date.now;
  const sleep = input.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const common = {
    workspaceId: input.workspaceId,
    includeBuildDiagnostics: true,
    includeBuildTimeline: true,
    includeRuntimeConsole: true,
  };
  const started = resultOf(
    await client.nativePreview.control({
      ...common,
      action: startAction(input),
    }),
  );
  if (!started.ok) {
    return {
      stages: [],
      failureCode: started.code,
    };
  }
  const deadline = now() + input.waitMs;
  let state = started.state;
  let lastPhase = "";
  for (;;) {
    if (state && state.phase !== lastPhase) {
      lastPhase = state.phase;
      input.onPhase?.(state.phase);
    }
    if (state && (state.phase === "launched" || state.phase === "connected")) {
      return { stages: stagesFromTimeline(state), state };
    }
    if (state && (state.phase === "failed" || state.phase === "stopped")) {
      return {
        stages: stagesFromTimeline(state),
        state,
        failureCode: state.code ?? "NATIVE_PREVIEW_FAILED",
      };
    }
    if (now() >= deadline) {
      return {
        stages: stagesFromTimeline(state),
        ...(state ? { state } : {}),
        failureCode: "HARNESS_WAIT_EXCEEDED",
      };
    }
    await sleep(input.pollMs);
    const polled = resultOf(
      await client.nativePreview.control({ ...common, action: { kind: "status" } }),
    );
    if (!polled.ok) return { stages: stagesFromTimeline(state), failureCode: polled.code };
    state = polled.state ?? state;
  }
}

/** Converts a launch outcome into matrix stages, marking the failing stage with exact text. */
/**
 * The wire carries one fixed message for a Gradle build that cannot resolve its SDK platform or
 * licences (adding a new one would break clients of the previous release). On Android that
 * message means the machine lacks something the person can install, so it is a refusal.
 */
const ENVIRONMENT_MESSAGE = "Build configuration could not be resolved.";

export function launchStages(outcome: LaunchOutcome, daemonLog: string[]): StageResult[] {
  const stages = [...outcome.stages];
  if (!outcome.failureCode) return stages;
  const diagnostics = issueText(outcome.state);
  const text = [
    `code ${outcome.failureCode}`,
    diagnostics ? `diagnostics: ${diagnostics}` : "",
    timelineSteps(outcome.state).length > 0
      ? `steps: ${timelineSteps(outcome.state)
          .map((step) => `${step.step}=${step.status}`)
          .join(",")}`
      : "",
    daemonLog.length > 0 ? `daemon log: ${daemonLog.slice(-4).join(" | ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  const running = timelineSteps(outcome.state).find((step) => step.status === "running");
  const failedStep = timelineSteps(outcome.state).find((step) => step.status === "failed");
  const stage: ValidationStage =
    (failedStep ? TIMELINE_STAGE[failedStep.step] : undefined) ??
    (running ? TIMELINE_STAGE[running.step] : undefined) ??
    "build";
  const refused =
    isRefusalCode(outcome.failureCode) ||
    (outcome.failureCode.startsWith("ANDROID_") &&
      (outcome.state?.buildDiagnostics?.issues ?? []).some(
        (issue) => issue.message === ENVIRONMENT_MESSAGE,
      ));
  const existing = stages.findIndex((entry) => entry.stage === stage);
  const failed: StageResult = {
    stage,
    status: refused ? "refused" : "fail",
    ...(refused ? { detail: text } : { error: text }),
    ...(existing >= 0 && stages[existing].ms !== undefined ? { ms: stages[existing].ms } : {}),
  };
  if (existing >= 0) stages[existing] = failed;
  else stages.push(failed);
  return stages;
}
