import type { NativePreviewState } from "@getpaseo/protocol/native-preview-control";
import { describe, expect, it } from "vitest";
import {
  chooseSelection,
  isRefusalCode,
  launchAndWait,
  launchStages,
  stagesFromTimeline,
  type NativePreviewControlClient,
} from "./flow.js";

function state(
  phase: NativePreviewState["phase"],
  steps: Array<{ step: string; status: string; durationMs?: number; reason?: string }> = [],
  extra: Partial<NativePreviewState> = {},
): NativePreviewState {
  return {
    projectId: "p1",
    workspaceId: "w1",
    targetId: "android-app",
    revision: 1,
    phase,
    buildTimeline: {
      sequence: 1,
      truncated: false,
      current: {
        id: "a1",
        startedAt: 1,
        outcome: "running",
        steps: steps.map((step, index) => ({
          sequence: index,
          observedAt: 1,
          ...step,
        })) as never,
      },
    },
    ...extra,
  };
}

function scripted(responses: Array<unknown>): {
  client: NativePreviewControlClient;
  calls: Array<{ kind: string }>;
} {
  const calls: Array<{ kind: string }> = [];
  let index = 0;
  return {
    calls,
    client: {
      nativePreview: {
        async control(input) {
          calls.push({ kind: input.action.kind });
          const next = responses[Math.min(index, responses.length - 1)];
          index += 1;
          return { result: next } as never;
        },
      },
    },
  };
}

const NO_WAIT = { sleep: async () => undefined };

describe("selection", () => {
  const targets = [
    {
      id: "android-app",
      platform: "android" as const,
      label: "app",
      variants: ["demoRelease", "demoDebug", "prodDebug"],
      schemes: [],
    },
    {
      id: "ios-x",
      platform: "ios" as const,
      label: "x",
      variants: [],
      schemes: ["Other", "Counter", "Counter (Demo)"],
    },
  ];

  it("prefers the plain debug variant, else the first debug variant", () => {
    expect(chooseSelection(targets, "android", "app").selection).toEqual({
      targetId: "android-app",
      variant: "demoDebug",
    });
    expect(
      chooseSelection([{ ...targets[0], variants: ["debug", "demoDebug"] }], "android", "app")
        .selection?.variant,
    ).toBe("debug");
  });

  it("chooses the scheme named like the project, then one containing it, then the first", () => {
    expect(chooseSelection(targets, "ios", "counter").selection).toEqual({
      targetId: "ios-x",
      scheme: "Counter",
    });
    expect(chooseSelection(targets, "ios", "demo").selection?.scheme).toBe("Counter (Demo)");
    expect(chooseSelection(targets, "ios", "zzz").selection?.scheme).toBe("Other");
  });

  it("explains when the project has no target for the platform", () => {
    expect(chooseSelection([targets[0]], "ios", "x")).toEqual({
      reason: "The preview found no ios target in this project.",
    });
  });
});

describe("timeline stages", () => {
  it("maps build, boot, install and launch steps with the preview's own durations", () => {
    expect(
      stagesFromTimeline(
        state("launched", [
          { step: "prepare", status: "succeeded", durationMs: 5 },
          { step: "build", status: "succeeded", durationMs: 90000 },
          { step: "boot", status: "succeeded", durationMs: 30000 },
          { step: "install", status: "succeeded", durationMs: 4000 },
          { step: "launch", status: "succeeded", durationMs: 2000 },
        ]),
      ),
    ).toEqual([
      { stage: "build", status: "pass", ms: 90000 },
      { stage: "boot", status: "pass", ms: 30000 },
      { stage: "install", status: "pass", ms: 4000 },
      { stage: "launch", status: "pass", ms: 2000 },
    ]);
  });

  it("reports a step the preview skipped as not applicable with its reason", () => {
    expect(
      stagesFromTimeline(
        state("launched", [{ step: "build", status: "skipped", reason: "already-ready" }]),
      ),
    ).toEqual([
      { stage: "build", status: "not-applicable", detail: "skipped by the preview: already-ready" },
    ]);
  });
});

describe("launch", () => {
  it("polls status until the app is launched", async () => {
    const { client, calls } = scripted([
      { ok: true, state: state("building") },
      { ok: true, state: state("booting") },
      {
        ok: true,
        state: state("launched", [{ step: "build", status: "succeeded", durationMs: 10 }]),
      },
    ]);
    const phases: string[] = [];
    const outcome = await launchAndWait(client, {
      workspaceId: "w1",
      selection: { targetId: "android-app", variant: "debug" },
      includeFlutter: false,
      waitMs: 60000,
      pollMs: 1,
      onPhase: (phase) => phases.push(phase),
      ...NO_WAIT,
    });
    expect(calls.map((call) => call.kind)).toEqual(["start", "status", "status"]);
    expect(phases).toEqual(["building", "booting", "launched"]);
    expect(outcome.failureCode).toBeUndefined();
    expect(outcome.stages).toEqual([{ stage: "build", status: "pass", ms: 10 }]);
  });

  it("returns the preview's failure code and marks the failing build stage with exact text", () => {
    const failed = state("failed", [{ step: "build", status: "failed", durationMs: 1234 }], {
      code: "ANDROID_BUILD_FAILED",
      buildDiagnostics: {
        stage: "compiling",
        completedUnits: 3,
        sequence: 1,
        truncated: false,
        issues: [
          {
            severity: "error",
            message: "Unresolved reference.",
            location: { path: "app/src/Main.kt", line: 12 },
          },
        ],
      },
    });
    const stages = launchStages(
      { stages: stagesFromTimeline(failed), state: failed, failureCode: "ANDROID_BUILD_FAILED" },
      ['Native preview failed {"reason":"gradle exited 1"}'],
    );
    expect(stages).toEqual([
      {
        stage: "build",
        status: "fail",
        ms: 1234,
        error:
          'code ANDROID_BUILD_FAILED; diagnostics: Unresolved reference. (app/src/Main.kt:12); steps: build=failed; daemon log: Native preview failed {"reason":"gradle exited 1"}',
      },
    ]);
  });

  it("words an unavailable preview as a refusal, not a failure", () => {
    expect(isRefusalCode("NATIVE_PREVIEW_PREPARATION_REQUIRED")).toBe(true);
    expect(isRefusalCode("ANDROID_BUILD_FAILED")).toBe(false);
    const stages = launchStages(
      { stages: [], failureCode: "NATIVE_PREVIEW_PREPARATION_REQUIRED" },
      [],
    );
    expect(stages).toEqual([
      { stage: "build", status: "refused", detail: "code NATIVE_PREVIEW_PREPARATION_REQUIRED" },
    ]);
  });

  it("reports a missing SDK platform as a refusal naming the preview's fixed message", () => {
    const failed = state("failed", [{ step: "build", status: "failed", durationMs: 80000 }], {
      code: "ANDROID_BUILD_FAILED",
      buildDiagnostics: {
        stage: "preparing",
        completedUnits: 0,
        sequence: 1,
        truncated: false,
        issues: [
          { severity: "error", message: "A required Android SDK platform is not installed." },
        ],
      },
    });
    const stages = launchStages(
      { stages: stagesFromTimeline(failed), state: failed, failureCode: "ANDROID_BUILD_FAILED" },
      [],
    );
    expect(stages).toEqual([
      {
        stage: "build",
        status: "refused",
        ms: 80000,
        detail:
          "code ANDROID_BUILD_FAILED; diagnostics: A required Android SDK platform is not installed.; steps: build=failed",
      },
    ]);
  });

  it("stops waiting at the harness deadline and says so", async () => {
    let clock = 0;
    const { client } = scripted([{ ok: true, state: state("building") }]);
    const outcome = await launchAndWait(client, {
      workspaceId: "w1",
      selection: { targetId: "android-app" },
      includeFlutter: false,
      waitMs: 10,
      pollMs: 1,
      now: () => clock,
      sleep: async () => {
        clock += 20;
      },
    });
    expect(outcome.failureCode).toBe("HARNESS_WAIT_EXCEEDED");
  });

  it("surfaces a rejected start request", async () => {
    const { client } = scripted([{ ok: false, code: "NATIVE_PREVIEW_BUSY" }]);
    const outcome = await launchAndWait(client, {
      workspaceId: "w1",
      selection: { targetId: "android-app" },
      includeFlutter: false,
      waitMs: 1000,
      pollMs: 1,
      ...NO_WAIT,
    });
    expect(outcome).toEqual({ stages: [], failureCode: "NATIVE_PREVIEW_BUSY" });
  });
});
