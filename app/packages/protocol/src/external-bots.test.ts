// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "vitest";
import { ExternalBotsRequestSchema, ExternalBotsResponseMessageSchema } from "./external-bots.js";
import { SessionInboundMessageSchema } from "./messages.js";

test("external Bot management messages require HTTPS wake URLs and tolerate newer keys", () => {
  const request = {
    type: "external-bots.request" as const,
    requestId: "r1",
    request: { action: "create_bot" as const, name: "Researcher", vendor: "grok-bot" as const },
  };
  expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
  expect(
    ExternalBotsRequestSchema.safeParse({
      action: "set_wake",
      botId: "ebot_1",
      wake: {
        kind: "grok-routine-webhook",
        url: "https://hooks.example/routine",
        token: "secret-token",
      },
    }).success,
  ).toBe(true);
  expect(
    ExternalBotsRequestSchema.safeParse({
      action: "set_wake",
      botId: "ebot_1",
      wake: {
        kind: "grok-routine-webhook",
        url: "http://hooks.example/routine",
        token: "secret-token",
      },
    }).success,
  ).toBe(false);
  expect(
    ExternalBotsResponseMessageSchema.parse({
      type: "external-bots.response",
      payload: { requestId: "r1", result: { ok: true }, error: null },
    }),
  ).toMatchObject({ payload: { error: null } });
});
