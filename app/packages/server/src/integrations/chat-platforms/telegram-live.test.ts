import { expect, it, vi } from "vitest";
import { createChatPlatformTransportFactory } from "./index.js";
import { createTelegramLiveMessage, WORKING_TEXT } from "./telegram-live.js";
import type { ChannelDelivery } from "../../features/chat-agents/channel-agent/index.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const timings = { placeholderMs: 5, editMs: 5 };
function live(call = vi.fn(async () => ({ message_id: 50 }) as unknown)) {
  const stops = new Map();
  const message = createTelegramLiveMessage({
    call,
    chatId: "42",
    userId: "42",
    route: {},
    stops,
    stop: async () => undefined,
    signal: new AbortController().signal,
    timings,
  });
  const sent = () => call.mock.calls as unknown as [string, Record<string, unknown>][];
  const of = (method: string) => sent().filter(([name]) => name === method);
  return { call, stops, message, of };
}

it("types at once, adds a Stop message, edits it and turns it into the answer", async () => {
  const { message, stops, of } = live();
  expect(of("sendChatAction")[0]?.[1]).toEqual({ chat_id: "42", action: "typing" });
  await vi.waitFor(() => expect(of("sendMessage")).toHaveLength(1));
  expect(of("sendMessage")[0]![1]).toMatchObject({ text: WORKING_TEXT });
  expect(JSON.stringify(of("sendMessage")[0]![1].reply_markup)).toContain("amble-stop");
  expect(stops.size).toBe(1);
  message.update(() => "Partial");
  await vi.waitFor(() => expect(of("editMessageText")[0]?.[1]).toMatchObject({ text: "Partial" }));
  expect(await message.settle("Answer")).toBe(true);
  expect(of("editMessageText").at(-1)![1]).toMatchObject({
    message_id: 50,
    text: "Answer",
    reply_markup: { inline_keyboard: [] },
  });
  expect(stops.size).toBe(0);
  await message.end("Stopped.");
  expect(of("editMessageText").at(-1)![1]).toMatchObject({ text: "Answer" });
});

it("adds nothing for a quick answer and marks an unanswered one", async () => {
  const quick = live();
  expect(await quick.message.settle("Answer")).toBe(false);
  expect(quick.of("sendMessage")).toHaveLength(0);

  const stopped = live();
  await vi.waitFor(() => expect(stopped.of("sendMessage")).toHaveLength(1));
  await stopped.message.end("Stopped.");
  expect(stopped.of("editMessageText").at(-1)![1]).toMatchObject({ text: "Stopped." });
});

it("lets only the author stop, and downloads a photo from an approved sender", async () => {
  const directory = createTempDirSync("amble-telegram-live-", { cleanup: "manual" });
  const requests: { method: string; body: Record<string, unknown> }[] = [];
  const chat = { id: 42, type: "private", first_name: "Fixture" };
  const from = { id: 42, is_bot: false, first_name: "Fixture" };
  const date = Math.floor(Date.now() / 1000);
  const updates: unknown[] = [
    {
      update_id: 1,
      message: {
        message_id: 7,
        from,
        chat,
        date,
        photo: [{ file_id: "photo-1", file_unique_id: "u", width: 1, height: 1 }],
      },
    },
  ];
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const http = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.startsWith("/file/")) return new Response(png);
    const method = url.pathname.split("/").at(-1)!;
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    requests.push({ method, body });
    let result: unknown = true;
    if (method === "getWebhookInfo") result = { url: "" };
    else if (method === "getMe")
      result = { id: 999, is_bot: true, first_name: "Amble", username: "lyre_fixture_bot" };
    else if (method === "getChat") result = chat;
    else if (method === "getFile") result = { file_path: "photos/a.png" };
    else if (method === "sendMessage") result = { message_id: 8, date, chat, text: body.text };
    else if (method === "getUpdates") {
      if (updates.length) result = updates.splice(0);
      else {
        await new Promise((resolve) => setTimeout(resolve, 10));
        init?.signal?.throwIfAborted();
        result = [];
      }
    }
    return Response.json({ ok: true, result });
  });
  vi.stubGlobal("fetch", http);
  const stop = vi.fn(async () => undefined);
  const deliveries: ChannelDelivery[] = [];
  const transport = createChatPlatformTransportFactory({ telegramLiveTimings: timings })({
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
    onMessage: async (delivery) => {
      deliveries.push(delivery);
      if (delivery.message.images) delivery.progress!(stop);
    },
  });
  try {
    await transport.start();
    const working = () => requests.find((request) => request.body.text === WORKING_TEXT);
    await vi.waitFor(() => expect(working()).toBeDefined(), { timeout: 3000 });
    expect(deliveries[0]!.message).toMatchObject({
      text: "[Photo]",
      images: [{ mimeType: "image/png" }],
    });
    const markup = working()!.body.reply_markup as {
      inline_keyboard: { callback_data: string }[][];
    };
    const press = (update_id: number, user: typeof from) => ({
      update_id,
      callback_query: {
        id: String(update_id),
        from: user,
        chat_instance: "1",
        data: markup.inline_keyboard[0]![0]!.callback_data,
        message: { message_id: 8, date, chat, from: { ...from, id: 999, is_bot: true } },
      },
    });
    updates.push(press(2, { ...from, id: 77 }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(stop).not.toHaveBeenCalled();
    updates.push(press(3, from));
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce(), { timeout: 3000 });
    const slash = (update_id: number, text: string) => ({
      update_id,
      message: {
        message_id: update_id,
        from,
        chat,
        date,
        text,
        entities: [{ type: "bot_command", offset: 0, length: text.length }],
      },
    });
    updates.push(slash(9, "/new"), slash(10, "/status"));
    await vi.waitFor(
      () =>
        expect(deliveries.map((delivery) => delivery.message.text)).toEqual(
          expect.arrayContaining(["/new", "/status"]),
        ),
      { timeout: 3000 },
    );
  } finally {
    await transport.stop();
    vi.unstubAllGlobals();
    removeTempDirSync(directory);
  }
});
