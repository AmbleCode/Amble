import { expect, it } from "vitest";
import {
  DependencyAlertsRequestSchema,
  DependencyAlertsSnapshotSchema,
} from "./dependency-alerts.js";
it("accepts only the bounded scoped read request", () => {
  const request = {
    type: "workspace.dependency_alerts.request",
    requestId: "r",
    workspaceId: "w",
    cwd: "/approved",
  };
  expect(DependencyAlertsRequestSchema.safeParse(request).success).toBe(true);
  expect(
    DependencyAlertsRequestSchema.safeParse({ ...request, repository: "foreign/repo" }).success,
  ).toBe(false);
  expect(DependencyAlertsRequestSchema.safeParse({ ...request, action: "dismiss" }).success).toBe(
    false,
  );
});
it("rejects arbitrary repository targets and oversized finding arrays", () => {
  const snapshot = {
    repository: "https://evil.example",
    fetchedAt: "2026-10-24T12:00:00Z",
    limited: false,
    alerts: [],
  };
  expect(DependencyAlertsSnapshotSchema.safeParse(snapshot).success).toBe(false);
  expect(
    DependencyAlertsSnapshotSchema.safeParse({
      ...snapshot,
      repository: "owner/repo",
      alerts: Array(51).fill({}),
    }).success,
  ).toBe(false);
});
