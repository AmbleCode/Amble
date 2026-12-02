import { expect, test } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
import { PreviewAccessStateSchema } from "./preview-access.js";

const approval = {
  type: "preview.access.approve.request",
  requestId: "request",
  workspaceId: "notes",
  scriptName: "web",
  label: "Phone",
};
test("remote preview approval is closed and cannot widen an app-only invitation", () => {
  expect(SessionInboundMessageSchema.safeParse(approval).success).toBe(true);
  expect(
    SessionInboundMessageSchema.safeParse({
      ...approval,
      streamScope: { sourceId: "notes", grant: "control" },
    }).success,
  ).toBe(true);
  for (const field of [
    { desktopAccess: true },
    { permissions: ["access.manage"] },
    { nativeScope: {} },
    { launchPolicy: "start-or-attach" },
    { allowBuildDownloads: true },
    { credential: "secret" },
    { streamScope: { sourceId: "notes", grant: "desktop-control" } },
    { label: " " },
    { workspaceId: "" },
  ])
    expect(SessionInboundMessageSchema.safeParse({ ...approval, ...field }).success).toBe(false);
});
test("state and revocation use correlated additive wire messages", () => {
  expect(
    SessionInboundMessageSchema.safeParse({
      type: "preview.access.state.request",
      requestId: "state",
    }).success,
  ).toBe(true);
  expect(
    SessionInboundMessageSchema.safeParse({
      type: "preview.access.revoke.request",
      requestId: "revoke",
      deviceId: "phone",
    }).success,
  ).toBe(true);
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "preview.access.revoke.response",
      payload: { requestId: "revoke", ok: true },
    }).success,
  ).toBe(true);
  const state = {
    remotePreview: true,
    targets: [],
    nativeTargets: [],
    devices: [],
    selections: [],
    streamSources: [],
  };
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "preview.access.state.response",
      payload: { requestId: "state", state },
    }).success,
  ).toBe(true);
  expect(PreviewAccessStateSchema.safeParse({ ...state, credential: "secret" }).success).toBe(
    false,
  );
  expect(
    PreviewAccessStateSchema.safeParse({
      ...state,
      streamSources: [{ id: "notes", targetRef: "/private" }],
    }).success,
  ).toBe(false);
});
