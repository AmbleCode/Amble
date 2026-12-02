import { expect, test } from "vitest";
import { SessionInboundMessageSchema } from "./messages.js";
import { EventResponsibilitySnapshotSchema } from "./event-responsibilities.js";
test("event requests admit only scope and controls, never actor/source event/command authority", () => {
  const request = {
    type: "workspace.event.responsibility.snapshot.request",
    requestId: "request",
    scope: { projectId: "registered", workspaceId: "workspace", scriptName: "script" },
  };
  expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
  expect(SessionInboundMessageSchema.safeParse({ ...request, actorId: "forged" }).success).toBe(
    false,
  );
  expect(SessionInboundMessageSchema.safeParse({ ...request, executionId: "forged" }).success).toBe(
    false,
  );
  expect(
    SessionInboundMessageSchema.safeParse({
      ...request,
      scope: { ...request.scope, scriptName: "x".repeat(121) },
    }).success,
  ).toBe(false);
});
test("outgoing proposals are bounded, connected-only and distinct from running tasks", () => {
  const snapshot = {
    scope: { projectId: "registered", workspaceId: "workspace", scriptName: "script" },
    enabled: true,
    availability: "listening",
    monitoring: "connected_session",
    offlinePolicy: "Disconnected runs unknown",
    proposals: [],
  };
  expect(EventResponsibilitySnapshotSchema.safeParse(snapshot).success).toBe(true);
  expect(
    EventResponsibilitySnapshotSchema.safeParse({ ...snapshot, monitoring: "host_online" }).success,
  ).toBe(false);
  expect(
    EventResponsibilitySnapshotSchema.safeParse({ ...snapshot, actor: "private" }).success,
  ).toBe(false);
});
