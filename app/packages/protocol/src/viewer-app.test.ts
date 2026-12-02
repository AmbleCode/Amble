import { expect, test } from "vitest";
import { ViewerAppRequestSchema, ViewerAppResponseSchema } from "./viewer-app.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
const request = {
  type: "preview.viewer-app.request",
  requestId: "choice",
  workspaceId: "notes",
  operation: "select",
  scriptName: "amble-local-publish:notes",
  expectedScriptName: null,
};
test("viewer app selection is an additive closed contract with a required expected saved choice", () => {
  expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
  for (const invalid of [
    { ...request, workspaceId: "" },
    { ...request, desktop: true },
    { ...request, scriptName: "" },
    { ...request, expectedScriptName: undefined },
  ])
    expect(ViewerAppRequestSchema.safeParse(invalid).success).toBe(false);
  const response = {
    type: "preview.viewer-app.response",
    payload: {
      requestId: "choice",
      workspaceId: "notes",
      selected: request.scriptName,
      targets: [
        {
          workspaceId: "notes",
          scriptName: request.scriptName,
          title: "Notes",
          publishedBuild: true,
          available: true,
        },
      ],
    },
  };
  expect(SessionOutboundMessageSchema.safeParse(response).success).toBe(true);
  expect(
    ViewerAppResponseSchema.safeParse({
      ...response,
      payload: { ...response.payload, credential: "denied" },
    }).success,
  ).toBe(false);
});
test("build versions are opt-in and carry bounded closed metadata", () => {
  expect(
    ViewerAppRequestSchema.parse({ ...request, includeBuildVersions: true }).includeBuildVersions,
  ).toBe(true);
  expect(
    ViewerAppRequestSchema.safeParse({ ...request, includeBuildVersions: false }).success,
  ).toBe(false);
  const response = {
    type: "preview.viewer-app.response",
    payload: {
      requestId: "choice",
      workspaceId: "notes",
      selected: request.scriptName,
      targets: [
        {
          workspaceId: "notes",
          scriptName: request.scriptName,
          title: "Notes",
          publishedBuild: true,
          available: true,
          buildVersion: {
            appId: "notes",
            releaseId: "fixed",
            createdAt: "2026-10-03T10:00:00.000Z",
          },
        },
      ],
    },
  };
  expect(ViewerAppResponseSchema.safeParse(response).success).toBe(true);
  response.payload.targets[0]!.buildVersion.createdAt = "invalid";
  expect(ViewerAppResponseSchema.safeParse(response).success).toBe(false);
});
