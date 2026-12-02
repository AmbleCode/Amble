import { expect, it } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  ServerInfoStatusPayloadSchema,
} from "./messages.js";

it("keeps earned-reset capability optional for previous hosts", () => {
  expect(
    ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "old",
      features: { usageSources: true },
    }).features?.usageResets,
  ).toBeUndefined();
  expect(
    ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "new",
      features: { usageResets: true },
    }).features?.usageResets,
  ).toBe(true);
});
it("only accepts bounded host report identity and a UUID attempt key", () => {
  const input = {
    type: "usage.reset.consume.request",
    requestId: "r",
    reportId: "codex:one",
    idempotencyKey: "00000000-0000-4000-8000-000000000000",
  };
  expect(
    SessionInboundMessageSchema.parse({
      ...input,
      input: { codexHome: "/untrusted" },
      accessToken: "untrusted",
    }),
  ).toEqual(input);
  expect(SessionInboundMessageSchema.safeParse({ ...input, idempotencyKey: "" }).success).toBe(
    false,
  );
  expect(
    SessionInboundMessageSchema.safeParse({ ...input, reportId: "x".repeat(257) }).success,
  ).toBe(false);
});
it.each(["reset", "alreadyRedeemed", "nothingToReset", "noCredit"])(
  "retains precise provider outcome %s",
  (outcome) => {
    expect(
      SessionOutboundMessageSchema.parse({
        type: "usage.reset.consume.response",
        payload: { requestId: "r", outcome },
      }),
    ).toMatchObject({ payload: { outcome } });
  },
);
