import { describe, expect, it } from "vitest";
import { NtfySettingsUpdateSchema, NtfySettingsSnapshotSchema } from "./ntfy-notifications.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

const update = {
  enabled: true,
  serverUrl: "https://ntfy.example",
  topic: "private-topic",
  payloadScope: "status-only",
  auth: { action: "replace", token: "test-secret" },
};

describe("recipient-scoped ntfy wire contracts", () => {
  it("admits bounded configuration without caller-controlled identity", () => {
    const request = {
      type: "notifications.ntfy.update.request",
      requestId: "save",
      settings: update,
    };
    expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
    expect(
      SessionInboundMessageSchema.safeParse({ ...request, principalId: "other" }).success,
    ).toBe(false);
    expect(NtfySettingsUpdateSchema.safeParse({ ...update, clientId: "other" }).success).toBe(
      false,
    );
  });
  it.each(["\r\nInjected: value", "\0", "a".repeat(4097)])(
    "rejects invalid or oversized secrets",
    (token) => {
      expect(
        NtfySettingsUpdateSchema.safeParse({ ...update, auth: { action: "replace", token } })
          .success,
      ).toBe(false);
    },
  );
  it("keeps saved secrets outside the response schema", () => {
    const settings = {
      enabled: true,
      serverUrl: update.serverUrl,
      topic: update.topic,
      payloadScope: "status-only",
      hasAuthToken: true,
      revision: "revision",
    };
    expect(
      SessionOutboundMessageSchema.parse({
        type: "notifications.ntfy.get.response",
        payload: { requestId: "get", settings },
      }),
    ).toMatchObject({ payload: { settings } });
    expect(
      NtfySettingsSnapshotSchema.safeParse({ ...settings, authToken: "test-secret" }).success,
    ).toBe(false);
  });
  it("retains older request shapes and denies fabricated auth updates", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "notifications.ntfy.get.request",
        requestId: "get",
      }).success,
    ).toBe(true);
    expect(
      NtfySettingsUpdateSchema.safeParse({ ...update, auth: { action: "keep", token: "hidden" } })
        .success,
    ).toBe(false);
  });
});
