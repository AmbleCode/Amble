import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { createChatPlatformTransportFactory } from "./index.js";
import type { ChannelDelivery } from "../../features/chat-agents/channel-agent/index.js";

// Exercise the installed Chat and Telegram adapters together. Only the HTTP
// boundary is simulated; no credential or Telegram account is used.
it("polls, routes, replies and cancels through the actual Telegram SDK", async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "amble-telegram-sdk-"));
  const requests: { method: string; body: Record<string, unknown> }[] = [];
  let delivered = false;
  let pollAborted = false;
  const user = { id: 42, is_bot: false, first_name: "Fixture" };
  const chat = { id: 42, type: "private", first_name: "Fixture" };
  const message = {
    message_id: 7,
    from: user,
    chat,
    date: Math.floor(Date.now() / 1000),
    text: "hello",
  };
  const http = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    expect(url.origin).toBe("https://api.telegram.org");
    const method = url.pathname.split("/").at(-1)!;
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    requests.push({ method, body });
    let result: unknown;
    if (method === "getWebhookInfo") result = { url: "" };
    else if (method === "getMe")
      result = { id: 999, is_bot: true, first_name: "Amble", username: "lyre_fixture_bot" };
    else if (method === "getChat") result = chat;
    else if (method === "getUpdates" && !delivered) {
      delivered = true;
      result = [{ update_id: 101, message }];
    } else if (method === "getUpdates") {
      return new Promise<Response>((_resolve, reject) => {
        const abort = () => {
          pollAborted = true;
          reject(new DOMException("Aborted", "AbortError"));
        };
        if (init?.signal?.aborted) abort();
        else init?.signal?.addEventListener("abort", abort, { once: true });
      });
    } else if (method === "sendMessage") result = { ...message, message_id: 8, text: body.text };
    else throw new Error(`Unexpected Telegram method: ${method}`);
    return Response.json({ ok: true, result });
  });
  vi.stubGlobal("fetch", http);
  const onMessage = vi.fn(async (delivery: ChannelDelivery) => {
    expect(delivery.message).toMatchObject({
      platform: "telegram",
      userId: "42",
      channelId: "42",
      text: "hello",
    });
    await delivery.reply("Fixture reply", new AbortController().signal);
  });
  const transport = createChatPlatformTransportFactory()({
    directory,
    signal: new AbortController().signal,
    connection: {
      connectionId: "telegram-fixture",
      platform: "telegram",
      credentials: { platform: "telegram", botToken: "123:synthetic" },
      provider: "claude",
      mode: "chat",
      projectId: null,
      enabled: true,
      allowedUserIds: ["42"],
      allowedChannelIds: ["42"],
    },
    onMessage,
  });
  try {
    await transport.start();
    await vi.waitFor(
      () =>
        expect(requests.find((request) => request.method === "sendMessage")?.body).toMatchObject({
          chat_id: "42",
          text: "Fixture reply",
        }),
      { timeout: 3000 },
    );
    await vi.waitFor(() =>
      expect(requests.filter((request) => request.method === "getUpdates")).toHaveLength(2),
    );
    expect(onMessage).toHaveBeenCalledOnce();
    expect(requests.some((request) => request.method === "deleteWebhook")).toBe(false);
    expect(requests.filter((request) => request.method === "getUpdates")[1]?.body.offset).toBe(102);
  } finally {
    await transport.stop();
    vi.unstubAllGlobals();
    rmSync(directory, { recursive: true, force: true });
  }
  expect(pollAborted).toBe(true);
  expect(transport.status().state).toBe("disabled");
});

// A transient poll failure is retried by the SDK, which
// reports no recovery. A quiet bot must not stay "failed" after the API is back.
it("reports polling failure, then recovers to online without any inbound message", async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "amble-telegram-recover-"));
  let failedOnce = false;
  let polls = 0;
  const http = vi.fn<typeof fetch>(async (input, init) => {
    const method = new URL(String(input)).pathname.split("/").at(-1)!;
    let result: unknown;
    if (method === "getWebhookInfo") result = { url: "" };
    else if (method === "getUpdates" && polls++ === 0) result = [];
    else if (method === "getMe")
      result = { id: 999, is_bot: true, first_name: "Amble", username: "lyre_fixture_bot" };
    else if (method === "getUpdates" && !failedOnce) {
      failedOnce = true;
      throw new TypeError("fetch failed");
    } else if (method === "getUpdates") {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("A", "AbortError")), {
          once: true,
        });
      });
    } else throw new Error(`Unexpected Telegram method: ${method}`);
    return Response.json({ ok: true, result });
  });
  vi.stubGlobal("fetch", http);
  const transport = createChatPlatformTransportFactory({ telegramRecoveryDelayMs: 20 })({
    directory,
    signal: new AbortController().signal,
    connection: {
      connectionId: "telegram-recover",
      platform: "telegram",
      credentials: { platform: "telegram", botToken: "123:synthetic" },
      provider: "claude",
      mode: "chat",
      projectId: null,
      enabled: true,
      allowedUserIds: ["42"],
      allowedChannelIds: ["42"],
    },
    onMessage: async () => undefined,
  });
  try {
    const seen: string[] = [];
    const watch = setInterval(() => seen.push(transport.status().diagnosticCode ?? "ok"), 2);
    await transport.start();
    await vi.waitFor(() => expect(failedOnce).toBe(true));
    await vi.waitFor(
      () => {
        expect(transport.status()).toEqual({ state: "online" });
        expect(seen).toContain("CHANNEL_TELEGRAM_POLLING_FAILED");
      },
      { timeout: 3000 },
    );
    clearInterval(watch);
  } finally {
    await transport.stop();
    vi.unstubAllGlobals();
    rmSync(directory, { recursive: true, force: true });
  }
});

// During a host drain getUpdates stops (the pending long-poll is aborted and
// no further poll acknowledges anything), while sending keeps working for admitted work.
it("stops polling on stopInbound and keeps sending", async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "amble-telegram-stop-inbound-"));
  const methods: string[] = [];
  let pollAborted = false;
  const http = vi.fn<typeof fetch>(async (input, init) => {
    const method = new URL(String(input)).pathname.split("/").at(-1)!;
    methods.push(method);
    let result: unknown;
    if (method === "getWebhookInfo") result = { url: "" };
    else if (method === "getMe")
      result = { id: 999, is_bot: true, first_name: "Amble", username: "lyre_fixture_bot" };
    else if (method === "getUpdates")
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => {
            pollAborted = true;
            reject(new DOMException("A", "AbortError"));
          },
          { once: true },
        );
      });
    else if (method === "sendMessage") result = { message_id: 5, chat: { id: 42 }, date: 1 };
    else throw new Error(`Unexpected Telegram method: ${method}`);
    return Response.json({ ok: true, result });
  });
  vi.stubGlobal("fetch", http);
  const transport = createChatPlatformTransportFactory()({
    directory,
    signal: new AbortController().signal,
    connection: {
      connectionId: "telegram-stop-inbound",
      platform: "telegram",
      credentials: { platform: "telegram", botToken: "123:synthetic" },
      provider: "claude",
      mode: "chat",
      projectId: null,
      enabled: true,
      allowedUserIds: ["42"],
      allowedChannelIds: ["42"],
    },
    onMessage: async () => undefined,
  });
  try {
    await transport.start();
    await vi.waitFor(() => expect(methods).toContain("getUpdates"));
    await transport.stopInbound!();
    expect(pollAborted).toBe(true);
    const polls = methods.filter((method) => method === "getUpdates").length;
    await transport.notify!({ channelId: "42" }, "Still here", AbortSignal.timeout(2_000));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(methods.filter((method) => method === "getUpdates")).toHaveLength(polls);
    expect(methods).toContain("sendMessage");
  } finally {
    await transport.stop();
    vi.unstubAllGlobals();
    rmSync(directory, { recursive: true, force: true });
  }
});
