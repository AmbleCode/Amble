import { expect, test } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

test("provider installation accepts only fixed IDs and no executable, URL or path input", () => {
  expect(
    SessionInboundMessageSchema.parse({
      type: "provider.install.start.request",
      requestId: "r1",
      providerId: "codex",
    }).type,
  ).toBe("provider.install.start.request");
  expect(
    SessionInboundMessageSchema.safeParse({
      type: "provider.install.start.request",
      requestId: "r2",
      providerId: "codex",
      update: true,
    }).success,
  ).toBe(true);
  expect(
    SessionInboundMessageSchema.safeParse({
      type: "provider.install.status.request",
      requestId: "r3",
      includeUpdates: true,
    }).success,
  ).toBe(true);
  for (const input of [
    { type: "provider.install.start.request", requestId: "r1", providerId: "../codex" },
    {
      type: "provider.install.start.request",
      requestId: "r1",
      providerId: "codex",
      command: "shell",
    },
    {
      type: "provider.install.start.request",
      requestId: "r1",
      providerId: "codex",
      url: "https://example.test",
    },
    { type: "provider.install.cancel.request", requestId: "r1", providerId: "unknown" },
  ])
    expect(SessionInboundMessageSchema.safeParse(input).success).toBe(false);
});

test("provider installation progress is bounded and contains no raw installer output", () => {
  const response = {
    type: "provider.install.status.response",
    payload: {
      requestId: "r1",
      recipes: [
        {
          id: "codex",
          label: "Codex",
          version: "0.154.0",
          installedVersion: "0.100.0",
          source: "system",
          updateAvailable: true,
        },
      ],
      job: {
        providerId: "codex",
        serverId: "host",
        phase: "installing",
        message: "Preparing the installer",
        code: null,
      },
    },
  };
  expect(SessionOutboundMessageSchema.safeParse(response).success).toBe(true);
  expect(
    SessionOutboundMessageSchema.safeParse({
      ...response,
      payload: { ...response.payload, job: { ...response.payload.job, message: "x".repeat(161) } },
    }).success,
  ).toBe(false);
});
