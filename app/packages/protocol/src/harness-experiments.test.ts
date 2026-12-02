import { expect, test } from "vitest";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";
import {
  HarnessExperimentReportSchema,
  HarnessExperimentSnapshotSchema,
  HarnessExperimentSelectionSnapshotSchema,
} from "./harness-experiments.js";

const snapshot = {
  projectId: "p",
  enabled: false,
  version: 1,
  supportedRuntimes: ["amble-ai", "remote-model"],
  lastReport: null,
};
test("additive bounded experiment messages and old-peer feature absence", () => {
  expect(
    ServerInfoStatusPayloadSchema.parse({ status: "server_info", serverId: "host" }).features
      ?.harnessExperiments,
  ).toBeUndefined();
  expect(
    ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "host",
      features: { harnessExperiments: true },
    }).features?.harnessExperiments,
  ).toBe(true);
  for (const type of ["harness_experiment_get_request", "harness_experiment_set_request"]) {
    const request = {
      type,
      requestId: "r",
      projectId: "p",
      ...(type.includes("_set_") ? { enabled: true } : {}),
    };
    expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
    for (const injected of [
      { harnessExperiment: {} },
      { profile: "execute source" },
      { projectPath: "C:/secret" },
    ])
      expect(SessionInboundMessageSchema.safeParse({ ...request, ...injected }).success).toBe(
        false,
      );
    expect(
      SessionInboundMessageSchema.safeParse({ ...request, projectId: "x".repeat(257) }).success,
    ).toBe(false);
    expect(SessionInboundMessageSchema.safeParse({ ...request, enabled: "true" }).success).toBe(
      false,
    );
  }
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "harness_experiment_get_response",
      payload: { requestId: "r", snapshot },
    }).success,
  ).toBe(true);
});
test("reports have a strict source-free boundary in canonical and transport validators", () => {
  const report = {
    outcome: "baseline",
    proposals: 2,
    evaluations: 2,
    evidenceItems: 3,
    elapsedMs: 5,
  };
  expect(HarnessExperimentReportSchema.safeParse(report).success).toBe(true);
  for (const changed of [
    { proposals: 9 },
    { evidenceItems: 129 },
    { elapsedMs: -1 },
    { source: "private" },
    { reasoning: "hidden" },
  ]) {
    const response = {
      type: "session",
      message: {
        type: "harness_experiment_get_response",
        payload: {
          requestId: "r",
          snapshot: { ...snapshot, lastReport: { ...report, ...changed } },
        },
      },
    };
    expect(validateWSOutboundMessage(response).success).toBe(false);
  }
});

test("selection opt-in is explicit, bounded, and keeps strict legacy snapshots unchanged", () => {
  const selection = {
    ...snapshot,
    version: 2,
    harness: "harness2",
    projectHarness: "harness2",
    projectOccupied: false,
  };
  expect(HarnessExperimentSelectionSnapshotSchema.safeParse(selection).success).toBe(true);
  expect(HarnessExperimentSnapshotSchema.safeParse(selection).success).toBe(false);
  expect(HarnessExperimentSnapshotSchema.safeParse(snapshot).success).toBe(true);
  const request = {
    type: "harness_experiment_set_request",
    requestId: "r",
    projectId: "p",
    enabled: true,
    harness: "harness2",
  };
  expect(SessionInboundMessageSchema.safeParse(request).success).toBe(false);
  expect(SessionInboundMessageSchema.safeParse({ ...request, selectionVersion: 2 }).success).toBe(
    true,
  );
  for (const invalid of [{ harness: "unreviewed" }, { selectionVersion: 3 }, { source: "private" }])
    expect(
      SessionInboundMessageSchema.safeParse({ ...request, selectionVersion: 2, ...invalid })
        .success,
    ).toBe(false);
  expect(
    SessionInboundMessageSchema.safeParse({
      type: "harness_experiment_get_request",
      requestId: "g",
      projectId: "p",
      selectionVersion: 2,
    }).success,
  ).toBe(true);
  expect(
    ServerInfoStatusPayloadSchema.parse({ status: "server_info", serverId: "h" }).features
      ?.harnessExperimentSelection,
  ).toBeUndefined();
  for (const candidate of [snapshot, selection]) {
    const envelope = {
      type: "session",
      message: {
        type: "harness_experiment_get_response",
        payload: { requestId: "r", snapshot: candidate },
      },
    };
    expect(SessionOutboundMessageSchema.safeParse(envelope.message).success).toBe(true);
    expect(validateWSOutboundMessage(envelope).success).toBe(true);
  }
  expect(
    HarnessExperimentSelectionSnapshotSchema.safeParse({ ...selection, principalId: "private" })
      .success,
  ).toBe(false);
});
