import { describe, expect, test } from "vitest";
import {
  NativeBuildDiagnosticsSchema,
  NativeRuntimeConsoleSchema,
  NativeBuildTimelineSchema,
  NativePreviewUpdateModeSchema,
  NativePreviewControlRequestSchema,
  NativePreviewControlResponseSchema,
} from "./native-preview-control.js";

const base = {
  type: "native.preview.control.request" as const,
  requestId: "req-1",
  workspaceId: "workspace",
};
describe("native preview control protocol", () => {
  test("runtime and timeline contracts are independent, bounded and contain no arbitrary app text", () => {
    const runtime = {
      sequence: 1,
      state: "streaming",
      truncated: false,
      suppressedCount: 0,
      records: [
        {
          sequence: 1,
          observedAt: 1000,
          source: "flutter",
          level: "error",
          code: "APP_TYPE_ERROR",
          occurrences: 1,
          location: { path: "lib/main.dart", line: 4 },
        },
      ],
    };
    const timeline = {
      sequence: 2,
      truncated: false,
      current: {
        id: "build:1",
        targetId: "flutter_ios",
        revision: 1,
        startedAt: 1000,
        finishedAt: 1020,
        outcome: "succeeded",
        steps: [
          {
            sequence: 1,
            step: "build",
            status: "succeeded",
            observedAt: 1020,
            startedAt: 1000,
            finishedAt: 1020,
            durationMs: 20,
          },
        ],
      },
    };
    expect(NativeRuntimeConsoleSchema.safeParse(runtime).success).toBe(true);
    expect(NativeBuildTimelineSchema.safeParse(timeline).success).toBe(true);
    expect(NativeRuntimeConsoleSchema.safeParse({ ...runtime, rawOutput: "secret" }).success).toBe(
      false,
    );
    expect(
      NativeRuntimeConsoleSchema.safeParse({
        ...runtime,
        records: [{ ...runtime.records[0], code: "arbitrary secret" }],
      }).success,
    ).toBe(false);
    expect(
      NativeRuntimeConsoleSchema.safeParse({
        ...runtime,
        records: Array.from({ length: 129 }, () => runtime.records[0]),
      }).success,
    ).toBe(false);
    expect(
      NativeBuildTimelineSchema.safeParse({
        ...timeline,
        current: {
          ...timeline.current,
          steps: Array.from({ length: 33 }, () => timeline.current.steps[0]),
        },
      }).success,
    ).toBe(false);
    for (const optIns of [
      { includeRuntimeConsole: true },
      { includeBuildTimeline: true },
      { includeRuntimeConsole: true, includeBuildTimeline: true },
    ])
      expect(
        NativePreviewControlRequestSchema.safeParse({
          ...base,
          ...optIns,
          action: { kind: "status" },
        }).success,
      ).toBe(true);
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        action: { kind: "status", includeRuntimeConsole: true },
      }).success,
    ).toBe(false);
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        action: { kind: "inspect", includeFlutter: true },
      }).success,
    ).toBe(true);
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        action: { kind: "reload", mode: "hot-restart" },
      }).success,
    ).toBe(true);
  });
  test("build diagnostics and live updates are optional negotiated additions", () => {
    const legacy = { ...base, action: { kind: "status" } };
    expect(NativePreviewControlRequestSchema.parse(legacy)).toEqual(legacy);
    expect(
      NativePreviewControlRequestSchema.parse({ ...legacy, includeBuildDiagnostics: true })
        .includeBuildDiagnostics,
    ).toBe(true);
    expect(
      NativePreviewControlRequestSchema.safeParse({ ...legacy, includeBuildDiagnostics: "true" })
        .success,
    ).toBe(false);
    for (const updateMode of ["live", "bundled"]) {
      expect(NativePreviewUpdateModeSchema.parse(updateMode)).toBe(updateMode);
      expect(
        NativePreviewControlRequestSchema.safeParse({
          ...base,
          action: { kind: "start", targetId: "ios_app", updateMode },
        }).success,
      ).toBe(true);
    }
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        action: { kind: "start", targetId: "ios_app", updateMode: "clean" },
      }).success,
    ).toBe(false);
  });
  test("diagnostic contracts reject raw messages, escaped locations, invalid bounds and oversized snapshots", () => {
    const issue = {
      severity: "error",
      message: "Unresolved reference.",
      location: { path: "src/Main.kt", line: 12, column: 3 },
    };
    const snapshot = {
      stage: "compiling",
      completedUnits: 2,
      sequence: 1,
      truncated: false,
      issues: [issue],
    };
    expect(NativeBuildDiagnosticsSchema.safeParse(snapshot).success).toBe(true);
    for (const changed of [
      { ...snapshot, issues: [{ ...issue, message: "arbitrary compiler secret=private" }] },
      { ...snapshot, issues: Array.from({ length: 65 }, () => issue) },
      { ...snapshot, completedUnits: -1 },
      { ...snapshot, sequence: Number.MAX_SAFE_INTEGER + 1 },
      ...[
        "/private/Main.kt",
        "C:/private/Main.kt",
        "../Main.kt",
        "src/../Main.kt",
        "src\\Main.kt",
        "src/\nMain.kt",
      ].map((path) => ({
        stage: snapshot.stage,
        completedUnits: snapshot.completedUnits,
        sequence: snapshot.sequence,
        truncated: snapshot.truncated,
        issues: [{ severity: issue.severity, message: issue.message, location: { path } }],
      })),
      { ...snapshot, issues: [{ ...issue, location: { path: "Main.kt", line: 0 } }] },
      {
        ...snapshot,
        issues: Array.from({ length: 64 }, () => ({
          ...issue,
          location: { path: `${"界".repeat(490)}.kt` },
        })),
      },
    ])
      expect(NativeBuildDiagnosticsSchema.safeParse(changed).success).toBe(false);
  });
  test("watch opt-in is optional and does not authorize Expo watch generation or caller paths", () => {
    for (const action of [
      { kind: "inspect", includeWatchos: true },
      { kind: "start", targetId: "watchos_target", includeWatchos: true },
    ])
      expect(NativePreviewControlRequestSchema.parse({ ...base, action }).action).toEqual(action);
    for (const action of [
      { kind: "inspect", includeWatchos: "yes" },
      { kind: "project-prepare", platform: "watchos" },
      {
        kind: "start",
        targetId: "watchos_target",
        includeWatchos: true,
        projectPath: "/elsewhere",
      },
    ])
      expect(NativePreviewControlRequestSchema.safeParse({ ...base, action }).success).toBe(false);
  });
  test("tab identity is optional for legacy peers, bounded and echoed on scoped responses", () => {
    const legacy = { ...base, action: { kind: "inspect" } };
    expect(NativePreviewControlRequestSchema.parse(legacy)).toEqual(legacy);
    expect(
      NativePreviewControlRequestSchema.parse({
        ...legacy,
        previewId: "phone_1",
        action: { kind: "close" },
      }).previewId,
    ).toBe("phone_1");
    for (const previewId of ["", "../phone", "x".repeat(65)])
      expect(NativePreviewControlRequestSchema.safeParse({ ...legacy, previewId }).success).toBe(
        false,
      );
    expect(
      NativePreviewControlResponseSchema.parse({
        type: "native.preview.control.response",
        payload: {
          requestId: "req-1",
          workspaceId: "workspace",
          previewId: "phone_1",
          result: { ok: true },
        },
      }).payload.previewId,
    ).toBe("phone_1");
  });
  test("setup acceptance binds exact terms and artifact without caller-supplied paths", () => {
    const acceptance = {
      artifactId: "android-tools",
      version: "15859902",
      sourceUrl: "https://dl.google.com/android/repository/tool.zip",
      sha256: "a".repeat(64),
      licenseTextDigest: "b".repeat(64),
      accepted: true,
    };
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        action: { kind: "setup-install", acceptance },
      }).success,
    ).toBe(true);
    for (const changed of [
      { ...acceptance, sha256: "bad" },
      { ...acceptance, installationRoot: "../escape" },
      { ...acceptance, licenseTextDigest: "" },
      { ...acceptance, accepted: "yes" },
    ]) {
      expect(
        NativePreviewControlRequestSchema.safeParse({
          ...base,
          action: { kind: "setup-install", acceptance: changed },
        }).success,
      ).toBe(false);
    }
  });
  test("accepts bounded host device discovery and rejects malformed or oversized inventories", () => {
    expect(
      NativePreviewControlRequestSchema.parse({ ...base, action: { kind: "devices" } }).action,
    ).toEqual({ kind: "devices" });
    const response = {
      type: "native.preview.control.response" as const,
      payload: {
        requestId: "req-1",
        workspaceId: "workspace",
        result: {
          ok: true as const,
          devices: [{ id: "ios_sim_1", platform: "ios" as const, label: "iPhone 16 / iOS 27.0" }],
        },
      },
    };
    expect(NativePreviewControlResponseSchema.parse(response).payload.result).toEqual(
      response.payload.result,
    );
    expect(
      NativePreviewControlResponseSchema.safeParse({
        ...response,
        payload: {
          ...response.payload,
          result: {
            ok: true,
            devices: [{ id: "ios_sim_1", platform: "ios", label: "x".repeat(257) }],
          },
        },
      }).success,
    ).toBe(false);
    expect(
      NativePreviewControlResponseSchema.safeParse({
        ...response,
        payload: {
          ...response.payload,
          result: {
            ok: true,
            devices: Array.from({ length: 33 }, (_, index) => ({
              id: `device_${index}`,
              platform: "android",
              label: "Emulator",
            })),
          },
        },
      }).success,
    ).toBe(false);
  });
  test("accepts bounded inspect and debug start requests", () => {
    expect(
      NativePreviewControlRequestSchema.parse({ ...base, action: { kind: "inspect" } }),
    ).toBeTruthy();
    expect(
      NativePreviewControlRequestSchema.parse({
        ...base,
        action: { kind: "start", targetId: "android", variant: "debug", scheme: "Demo" },
      }),
    ).toBeTruthy();
  });
  test("Wear negotiation is optional, typed and does not permit Wear project generation or paths", () => {
    const action = { kind: "inspect", includeWearos: true };
    expect(NativePreviewControlRequestSchema.parse({ ...base, action }).action).toEqual(action);
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        action: { kind: "start", targetId: "wearos_test", variant: "debug", includeWearos: true },
      }).success,
    ).toBe(true);
    for (const invalid of [
      { kind: "inspect", includeWearos: "true" },
      { kind: "project-prepare", platform: "wearos" },
      { kind: "start", targetId: "wearos_test", includeWearos: true, systemImage: "../outside" },
      {
        kind: "start",
        targetId: "wearos_test",
        includeWearos: true,
        deviceProfile: "wearos_square",
      },
    ])
      expect(
        NativePreviewControlRequestSchema.safeParse({ ...base, action: invalid }).success,
      ).toBe(false);
  });
  test("rejects paths, environment fields, extra fields and non-debug variants", () => {
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        workspaceId: "../secret",
        action: { kind: "status" },
      }).success,
    ).toBe(false);
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        env: { SECRET: "x" },
        action: { kind: "status" },
      }).success,
    ).toBe(false);
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        action: { kind: "start", targetId: "android", variant: "release" },
      }).success,
    ).toBe(false);
    expect(
      NativePreviewControlRequestSchema.safeParse({
        ...base,
        action: { kind: "start", targetId: "android", variant: "freeDebug" },
      }).success,
    ).toBe(true);
  });
  test("bounds inventory and accepts fixed response errors", () => {
    const response = {
      type: "native.preview.control.response",
      payload: {
        requestId: "req-1",
        workspaceId: "workspace",
        result: { ok: false, code: "NATIVE_TARGET_DENIED" },
      },
    };
    expect(NativePreviewControlResponseSchema.parse(response).payload.result).toEqual(
      response.payload.result,
    );
    expect(
      NativePreviewControlResponseSchema.safeParse({
        ...response,
        payload: { ...response.payload, result: { ok: false, code: "raw stack" } },
      }).success,
    ).toBe(false);
  });
  test("reports bounded Android SDK package status without archive hashes or arbitrary errors", () => {
    const setup = {
      artifactId: "android-command-line-tools",
      version: "15859902",
      sourceUrl:
        "https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip",
      sha256: "a".repeat(64),
      licenseTextDigest: "b".repeat(64),
      licenseText: "terms",
      bytes: 155655386,
      status: "installed",
      packages: [
        {
          id: "platforms;android-36",
          revision: "2",
          licenseId: "android-sdk-license",
          bytes: 65878410,
          state: "acquisition-blocked",
          reason: "sha256-unavailable",
        },
      ],
    };
    const response = {
      type: "native.preview.control.response",
      payload: { requestId: "req-1", workspaceId: "workspace", result: { ok: true, setup } },
    };
    expect(NativePreviewControlResponseSchema.safeParse(response).success).toBe(true);
    expect(
      NativePreviewControlResponseSchema.safeParse({
        ...response,
        payload: {
          ...response.payload,
          result: {
            ok: true,
            setup: { ...setup, packages: [{ ...setup.packages[0], reason: "raw stack" }] },
          },
        },
      }).success,
    ).toBe(false);
  });
  test("accepts whitelisted native failure diagnostics without raw text", () => {
    const response = {
      type: "native.preview.control.response",
      payload: {
        requestId: "req-1",
        workspaceId: "workspace",
        result: {
          ok: true,
          state: {
            projectId: "project",
            workspaceId: "workspace",
            targetId: "android",
            revision: 2,
            phase: "failed",
            code: "ANDROID_DEVICE_FAILED",
          },
        },
      },
    };
    expect(NativePreviewControlResponseSchema.parse(response)).toEqual(response);
    expect(
      NativePreviewControlResponseSchema.safeParse({
        ...response,
        payload: {
          ...response.payload,
          result: {
            ok: true,
            state: { ...response.payload.result.state, code: "secret/path" },
          },
        },
      }).success,
    ).toBe(false);
  });
});
