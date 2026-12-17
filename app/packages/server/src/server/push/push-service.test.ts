// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import pino from "pino";
import { describe, expect, test } from "vitest";

import { PushService } from "./push-service.js";

describe("PushService", () => {
  test("requests high priority for every notification across batches", async () => {
    const requests: Record<string, unknown>[][] = [];
    const sendRequest: typeof fetch = async (_url, init) => {
      const messages = JSON.parse(String(init?.body)) as Record<string, unknown>[];
      requests.push(messages);
      return new Response(
        JSON.stringify({ data: messages.map(() => ({ status: "ok", id: "ticket" })) }),
      );
    };
    const service = new PushService({
      logger: pino({ level: "silent" }),
      revokeToken: () => undefined,
      sendRequest,
    });
    const tokens = Array.from({ length: 101 }, (_, index) => `ExponentPushToken[device-${index}]`);

    await service.sendPush(tokens, {
      title: "Agent finished",
      body: "Done",
      data: { agentId: "agent" },
    });

    expect(requests.map((batch) => batch.length)).toEqual([100, 1]);
    expect(requests.flat()).toEqual(
      tokens.map((token) => ({
        to: token,
        priority: "high",
        title: "Agent finished",
        body: "Done",
        data: { agentId: "agent" },
        sound: "default",
      })),
    );
  });
});

  test("a device's chosen tone names its bundled file and Android channel", async () => {
    const requests: Record<string, unknown>[][] = [];
    const sendRequest: typeof fetch = async (_url, init) => {
      const messages = JSON.parse(String(init?.body)) as Record<string, unknown>[];
      requests.push(messages);
      return new Response(JSON.stringify({ data: messages.map(() => ({ status: "ok" })) }));
    };
    const service = new PushService({
      logger: pino({ level: "silent" }),
      revokeToken: () => undefined,
      sendRequest,
    });
    await service.sendPush(
      ["phone-a", "phone-b"],
      { title: "Finished", body: "Done", categoryId: "agent" },
      undefined,
      undefined,
      new Map([
        ["phone-a", "marimba" as const],
        ["phone-b", "system" as const],
      ]),
    );
    expect(requests.flat()).toEqual([
      {
        to: "phone-a",
        title: "Finished",
        body: "Done",
        sound: "notification_marimba.wav",
        priority: "high",
        categoryId: "agent",
        channelId: "amble-notification-marimba",
      },
      {
        to: "phone-b",
        title: "Finished",
        body: "Done",
        sound: "default",
        priority: "high",
        categoryId: "agent",
        channelId: "default",
      },
    ]);
  });
