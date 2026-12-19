// Amble-written tests for the schedule push outcome returned by push delivery.
// No Conduit code is used.
import pino from "pino";
import { describe, expect, test } from "vitest";
import { PushService } from "./push-service.js";

const logger = pino({ level: "silent" });

describe("PushService delivery outcome", () => {
  test("a ticket accepted by the push service is delivered", async () => {
    const service = new PushService({
      logger,
      revokeToken: () => {},
      sendRequest: (async () =>
        new Response(JSON.stringify({ data: [{ status: "ok" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })) as typeof fetch,
    });
    const result = await service.sendPush(["ExponentPushToken[a]"], {
      title: "T",
      body: "B",
    });
    expect(result).toEqual({ delivered: 1, muted: 0, failed: 0, uncertain: 0 });
    service.dispose();
  });

  test("a refused request is a failure with its status", async () => {
    const service = new PushService({
      logger,
      revokeToken: () => {},
      sendRequest: (async () => new Response(null, { status: 400 })) as typeof fetch,
    });
    const result = await service.sendPush(["ExponentPushToken[a]"], {
      title: "T",
      body: "B",
    });
    expect(result.delivered).toBe(0);
    expect(result.failed).toBe(1);
    expect(result.reason).toBe("http:400");
    service.dispose();
  });

  test("a token rejected by the provider is failed, not delivered", async () => {
    const service = new PushService({
      logger,
      revokeToken: () => {},
      sendRequest: (async () =>
        new Response(
          JSON.stringify({ data: [{ status: "error", details: { error: "InvalidCredentials" } }] }),
          { status: 200, headers: { "content-type": "application/json" } },
        )) as typeof fetch,
    });
    const result = await service.sendPush(["ExponentPushToken[a]"], {
      title: "T",
      body: "B",
    });
    expect(result).toMatchObject({
      delivered: 0,
      failed: 1,
      reason: "provider:InvalidCredentials",
    });
    service.dispose();
  });

  test("an empty token list delivers nothing and is not an error", async () => {
    const service = new PushService({
      logger,
      revokeToken: () => {},
      sendRequest: (async () => {
        throw new Error("should not send");
      }) as typeof fetch,
    });
    const result = await service.sendPush([], { title: "T", body: "B" });
    expect(result).toEqual({ delivered: 0, muted: 0, failed: 0, uncertain: 0 });
    service.dispose();
  });
});
