import { expect, it } from "vitest";
import { createBlueBubblesTransport } from "./bluebubbles.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "imessage" as const,
  serverUrl: "http://192.168.1.20:1234",
  password: "bb-secret&1",
};
const message = (guid: string, sender: string, body: string, extra = {}) => ({
  guid,
  text: body,
  isFromMe: false,
  dateCreated: 1_700_000_000_000,
  handle: { address: sender },
  chats: [{ guid: `iMessage;-;${sender}` }],
  ...extra,
});

it("skips history, filters senders, and replies into the same chat", async () => {
  const sink = collector();
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  let polls = 0;
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ url, body });
    if (!url.includes("/message/query")) return json({ data: {} });
    polls += 1;
    const history = [message("old", "+15551234567", "old news")];
    if (polls === 1) return json({ data: history });
    return json({
      data: [
        ...history,
        message("stranger", "+19998887777", "let me in"),
        message("mine", "+15551234567", "echo", { isFromMe: true }),
        message("tapback", "+15551234567", "liked", { associatedMessageType: "like" }),
        message("group", "+15551234567", "not listed", {
          chats: [{ guid: "iMessage;+;chat1" }],
        }),
        message("new", "+15551234567", "hi"),
      ],
    });
  }) as unknown as typeof fetch;
  const transport = createBlueBubblesTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["+1 (555) 123-4567"],
        allowedChannelIds: [],
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    { fetch: fetchImpl, sleep: () => new Promise((resolve) => setTimeout(resolve, 5)) },
  );
  await transport.start();
  await until(() => sink.deliveries.length > 0 && polls > 3);
  expect(transport.status().state).toBe("online");
  expect(sink.deliveries.map((delivery) => delivery.message.eventId)).toEqual(["new"]);
  expect(sink.deliveries[0]!.message).toMatchObject({
    channelId: "+15551234567",
    threadId: "imessage:iMessage;-;+15551234567",
    text: "hi",
  });
  await sink.deliveries[0]!.reply("**done**", new AbortController().signal);
  const sent = calls.find((call) => call.url.includes("/message/text"))!;
  expect(sent.url).toBe("http://192.168.1.20:1234/api/v1/message/text?password=bb-secret%261");
  expect(sent.body).toMatchObject({ chatGuid: "iMessage;-;+15551234567", message: "done" });
  await transport.stop();
});

it("stops on a refused password without naming it", async () => {
  const sink = collector();
  const transport = createBlueBubblesTransport(
    {
      connection: connection({ credentials }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    { fetch: (async () => json({}, 401)) as unknown as typeof fetch },
  );
  await transport.start();
  await until(() => transport.status().state === "failed");
  expect(transport.status().diagnosticCode).toBe("CHANNEL_IMESSAGE_AUTH_FAILED");
  await transport.stop();
});
