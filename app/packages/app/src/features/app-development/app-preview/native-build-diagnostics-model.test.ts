import { expect, test } from "vitest";
import {
  nativeBuildIssueLocation,
  nativeBuildProgressText,
  readNativeBuildState,
} from "./native-build-diagnostics-model";
import type {
  NativeBuildDiagnostics,
  NativePreviewState,
} from "@getpaseo/protocol/native-preview-control";

const buildDiagnostics: NativeBuildDiagnostics = {
  stage: "compiling",
  completedUnits: 3,
  sequence: 2,
  truncated: false,
  issues: [
    {
      severity: "error",
      message: "Unresolved reference.",
      location: { path: "src/App.kt", line: 4, column: 2 },
    },
  ],
};
const state: NativePreviewState = {
  projectId: "project",
  workspaceId: "workspace",
  targetId: "target",
  revision: 5,
  phase: "building",
  buildDiagnostics,
};
const identity = { projectId: "project", workspaceId: "workspace", targetId: "target" };

test("late console or timeline observations cannot replace a newer snapshot in the same launch", () => {
  const current: NativePreviewState = {
    ...state,
    runtimeConsole: {
      sequence: 4,
      state: "streaming",
      truncated: false,
      suppressedCount: 0,
      records: [],
    },
    buildTimeline: { sequence: 3, truncated: false },
  };
  expect(
    readNativeBuildState(
      { ...current, runtimeConsole: { ...current.runtimeConsole!, sequence: 2 } },
      identity,
      current,
    ),
  ).toBe(current);
  expect(
    readNativeBuildState(
      { ...current, buildTimeline: { ...current.buildTimeline!, sequence: 2 } },
      identity,
      current,
    ),
  ).toBe(current);
  expect(
    readNativeBuildState(
      {
        ...current,
        revision: current.revision + 1,
        runtimeConsole: { ...current.runtimeConsole!, sequence: 0 },
      },
      identity,
      current,
    ),
  ).toMatchObject({ revision: current.revision + 1 });
});

test("accepts exact snapshots, fences older runs/observations and rejects other project or target data", () => {
  expect(readNativeBuildState(state, identity, null)).toEqual(state);
  expect(readNativeBuildState({ ...state, revision: 4 }, identity, state)).toBe(state);
  expect(
    readNativeBuildState(
      { ...state, buildDiagnostics: { ...buildDiagnostics, sequence: 1 } },
      identity,
      state,
    ),
  ).toBe(state);
  for (const changed of [
    { ...state, projectId: "other" },
    { ...state, workspaceId: "other" },
    { ...state, targetId: "other" },
    {
      ...state,
      buildDiagnostics: {
        ...buildDiagnostics,
        issues: [{ severity: "error", message: "raw private text" }],
      },
    },
  ])
    expect(readNativeBuildState(changed, identity, state)).toBeNull();
});
test("maps admitted positions through the existing source owner and reports observed units without percentages", () => {
  expect(nativeBuildIssueLocation(buildDiagnostics.issues[0]!)).toEqual({
    path: "src/App.kt",
    lineStart: 4,
    columnStart: 2,
  });
  expect(
    nativeBuildIssueLocation({ severity: "error", message: "Unresolved reference." }),
  ).toBeNull();
  expect(nativeBuildProgressText(buildDiagnostics)).toBe("Compiling · 3 compile steps observed");
  expect(
    nativeBuildProgressText({ ...buildDiagnostics, completedUnits: 0, stage: "linking" }),
  ).toBe("Linking");
});
