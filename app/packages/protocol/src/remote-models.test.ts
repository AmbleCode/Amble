import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  RemoteModelInputSchema,
  RemoteModelOutputSchema,
  RemoteModelRefSchema,
  RemoteModelSelectionsSchema,
  RemoteModelResultSchema,
  RemoteModelsReplySchema,
  RemoteModelsCompletedSchema,
} from "./remote-models.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

describe("remote inference wire boundary", () => {
  test("carries bounded provider diagnostics alongside the unchanged legacy result", () => {
    const failure = { message: "You've hit your limit · resets 4am", diagnostic: "rate_limit" };
    const result = { error: "REMOTE_MODEL_FAILED" as const };
    const completed = {
      type: "remote.models.completed" as const,
      payload: { subscriptionId: "s", result, failure },
    };
    const reply = {
      type: "remote.models.reply" as const,
      subscriptionId: "s",
      requestId: "r",
      result,
      failure,
    };
    expect(SessionOutboundMessageSchema.parse(completed)).toEqual(completed);
    expect(SessionInboundMessageSchema.parse(reply)).toEqual(reply);
    // These are the previous release's non-strict outer objects and strict result.
    const oldCompleted = z.object({
      type: z.literal("remote.models.completed"),
      payload: z.object({ subscriptionId: z.string(), result: RemoteModelResultSchema }),
    });
    const oldReply = z.object({
      type: z.literal("remote.models.reply"),
      subscriptionId: z.string(),
      requestId: z.string(),
      result: RemoteModelResultSchema,
    });
    expect(oldCompleted.parse(completed).payload).toEqual({ subscriptionId: "s", result });
    expect(oldReply.parse(reply)).not.toHaveProperty("failure");
    expect(RemoteModelsCompletedSchema.parse(oldCompleted.parse(completed))).toEqual(
      oldCompleted.parse(completed),
    );
    expect(RemoteModelsReplySchema.parse(oldReply.parse(reply))).toEqual(oldReply.parse(reply));
    expect(
      RemoteModelsCompletedSchema.safeParse({
        ...completed,
        payload: { ...completed.payload, failure: { message: "x".repeat(4097) } },
      }).success,
    ).toBe(false);
    expect(
      RemoteModelsReplySchema.safeParse({
        ...reply,
        failure: { message: "error", diagnostic: "x".repeat(8193) },
      }).success,
    ).toBe(false);
    expect(
      RemoteModelsReplySchema.safeParse({
        ...reply,
        failure: { message: "error", apiKey: "secret" },
      }).success,
    ).toBe(false);
  });
  test("rejects credentials and other unrecognized inference fields", () => {
    expect(
      RemoteModelRefSchema.safeParse({
        sourceServerId: "a",
        provider: "p",
        model: "m",
        apiKey: "secret",
      }).success,
    ).toBe(false);
    expect(
      RemoteModelInputSchema.safeParse({
        messages: [{ role: "user", content: "hi" }],
        apiKey: "secret",
      }).success,
    ).toBe(false);
    expect(RemoteModelOutputSchema.safeParse({ text: "ok", credential: "secret" }).success).toBe(
      false,
    );
  });
  test("bounds selection, individual strings and aggregate payload", () => {
    expect(
      RemoteModelSelectionsSchema.safeParse(
        Array.from({ length: 33 }, () => ({ sourceServerId: "a", provider: "p", model: "m" })),
      ).success,
    ).toBe(false);
    expect(RemoteModelOutputSchema.safeParse({ text: "x".repeat(131073) }).success).toBe(false);
    expect(
      RemoteModelInputSchema.safeParse({
        messages: Array.from({ length: 5 }, () => ({ role: "user", content: "x".repeat(131072) })),
      }).success,
    ).toBe(false);
  });
  test("bounds source labels sent with a selection", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "remote.models.set.request",
        requestId: "r",
        selections: [{ sourceServerId: "s", provider: "p", model: "m" }],
        sourceLabels: { s: "Studio Mac" },
      }).success,
    ).toBe(true);
    const labels = Object.fromEntries(
      Array.from({ length: 65 }, (_, index) => [`source-${index}`, "host"]),
    );
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "remote.models.set.request",
        requestId: "r",
        selections: [],
        sourceLabels: labels,
      }).success,
    ).toBe(false);
  });
  test("messages participate in the shared union without introducing a provider enum", () => {
    expect(
      SessionInboundMessageSchema.parse({
        type: "remote.models.register.request",
        requestId: "r",
        sourceServerId: "s",
        models: [{ provider: "custom-deepseek", model: "local/qwen" }],
      }).type,
    ).toBe("remote.models.register.request");
    expect(
      SessionOutboundMessageSchema.parse({
        type: "remote.models.completed",
        payload: { subscriptionId: "s", result: { value: { text: "done" } } },
      }).type,
    ).toBe("remote.models.completed");
  });
});
