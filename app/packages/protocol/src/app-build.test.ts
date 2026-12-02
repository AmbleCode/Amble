import { expect, test } from "vitest";
import {
  APP_BUILD_LABEL,
  AppBuildProgressSchema,
  readAppBuildRecord,
  type AppBuildProgress,
} from "./app-build.js";
import { ServerInfoStatusPayloadSchema } from "./messages.js";

const state: AppBuildProgress = {
  approach: "step-by-step",
  phase: "review",
  summary: "Review your habit tracker plan",
  requirements: [{ id: "habits", title: "Create and save habits", status: "pending" }],
  checkpoint: { id: "plan", nextStep: "Build and check habit creation and persistence" },
};

test("server-info remains valid when the older host omits app-build support", () => {
  expect(
    ServerInfoStatusPayloadSchema.parse({ status: "server_info", serverId: "old-host" }).features
      ?.appBuildProgress,
  ).toBeUndefined();
  expect(
    ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "new-host",
      features: { appBuildProgress: true },
    }).features?.appBuildProgress,
  ).toBe(true);
});

test("optional progress remains compatible with missing, unknown, or damaged labels", () => {
  for (const labels of [
    undefined,
    {},
    { [APP_BUILD_LABEL]: "{" },
    { [APP_BUILD_LABEL]: "x".repeat(32769) },
    { [APP_BUILD_LABEL]: JSON.stringify({ version: 2, revision: 1, state }) },
  ])
    expect(readAppBuildRecord(labels)).toBeNull();
  expect(
    readAppBuildRecord({
      unrelated: "retained",
      [APP_BUILD_LABEL]: JSON.stringify({ version: 1, revision: 3, state }),
    }),
  ).toEqual({ version: 1, revision: 3, state });
});

test("review requires a checkpoint and other phases cannot retain one", () => {
  expect(AppBuildProgressSchema.safeParse({ ...state, checkpoint: undefined }).success).toBe(false);
  expect(AppBuildProgressSchema.safeParse({ ...state, phase: "building" }).success).toBe(false);
  expect(
    AppBuildProgressSchema.safeParse({ ...state, phase: "building", checkpoint: undefined })
      .success,
  ).toBe(true);
});

test("verified requirements need evidence and blocked or untested scope cannot be ready", () => {
  expect(
    AppBuildProgressSchema.safeParse({
      ...state,
      requirements: [{ ...state.requirements[0], status: "verified" }],
    }).success,
  ).toBe(false);
  for (const status of ["pending", "implemented", "blocked"])
    expect(
      AppBuildProgressSchema.safeParse({
        ...state,
        phase: "ready-for-review",
        checkpoint: undefined,
        requirements: [
          { ...state.requirements[0], status, evidence: "Checked only the page load" },
        ],
      }).success,
    ).toBe(false);
  expect(
    AppBuildProgressSchema.safeParse({
      ...state,
      phase: "ready-for-review",
      checkpoint: undefined,
      requirements: [
        {
          ...state.requirements[0],
          status: "verified",
          evidence: "Created a habit; reloaded and confirmed it persisted",
        },
      ],
    }).success,
  ).toBe(true);
});

test("bounded unique requirements reject duplicate identity and unknown fields", () => {
  expect(
    AppBuildProgressSchema.safeParse({
      ...state,
      requirements: [...state.requirements, ...state.requirements],
    }).success,
  ).toBe(false);
  expect(AppBuildProgressSchema.safeParse({ ...state, approved: true }).success).toBe(false);
  expect(AppBuildProgressSchema.safeParse({ ...state, summary: "s".repeat(501) }).success).toBe(
    false,
  );
});
