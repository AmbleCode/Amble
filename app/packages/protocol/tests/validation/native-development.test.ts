import { beforeAll, expect, test } from "vitest";
import { WSOutboundMessageSchema } from "../../src/messages.js";
import { validateWSOutboundMessage } from "../../src/validation/ws-outbound.js";

let emitted: typeof validateWSOutboundMessage;
beforeAll(async () => {
  emitted = (await import("../../dist/validation/ws-outbound.js")).validateWSOutboundMessage;
}, 30000);
const peer = { serverId: "source", projectId: "project", workspaceId: "workspace" };
const messages = [
  {
    type: "connected.build.watch",
    payload: {
      subscriptionId: "watch",
      workspaceId: "workspace",
      source: peer,
      target: { ...peer, serverId: "mac" },
      sequence: 1,
      state: "changed",
    },
  },
  {
    type: "native.artifact.export.response",
    payload: {
      requestId: "export",
      workspaceId: "workspace",
      result: { kind: "failed", code: "NATIVE_EXPORT_SIGNING_REQUIRED" },
    },
  },
  ...["inspect", "cancel"].map((verb) => ({
    type: `native.build.readiness.${verb}.response`,
    payload: {
      requestId: "check",
      workspaceId: "workspace",
      result: {
        kind: "failed",
        inspectionId: "11111111-1111-4111-8111-111111111111",
        code: "NATIVE_BUILD_READINESS_UNKNOWN",
      },
    },
  })),
];
test.each(messages)(
  "canonical, source and shipped transport validators enforce strict $type",
  (message) => {
    for (const validate of [
      WSOutboundMessageSchema.safeParse.bind(WSOutboundMessageSchema),
      validateWSOutboundMessage,
      emitted,
    ]) {
      expect(validate({ type: "session", message }).success).toBe(true);
      expect(
        validate({
          type: "session",
          message: { ...message, payload: { ...message.payload, unexpected: "private" } },
        }).success,
      ).toBe(false);
      expect(
        validate({
          type: "session",
          message: { ...message, payload: { ...message.payload, workspaceId: "../outside" } },
        }).success,
      ).toBe(false);
    }
  },
);
