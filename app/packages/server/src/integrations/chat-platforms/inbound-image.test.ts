import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { createLineTransport } from "./line.js";
import { fetchInboundImage, sniffImage } from "./inbound-image.js";
import { collector, connection, until } from "./extra-test-support.js";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const bytesResponse = (bytes: Uint8Array, headers: Record<string, string> = {}) =>
  new Response(bytes as BodyInit, { status: 200, headers });
const signal = new AbortController().signal;
const base = {
  host: "api-data.line.me",
  url: "https://api-data.line.me/v2/bot/message/1/content",
  headers: {},
  signal,
};

it("types an image by its bytes, whatever the platform called it", () => {
  expect(sniffImage(PNG)).toBe("image/png");
  expect(sniffImage(JPEG)).toBe("image/jpeg");
  expect(sniffImage(new TextEncoder().encode("<html>"))).toBeUndefined();
  expect(sniffImage(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 2]))).toBeUndefined();
});

it("fetches only from its own host, follows no redirect, and stops at the size cap", async () => {
  const ok = await fetchInboundImage({
    ...base,
    fetchImpl: (async () => bytesResponse(PNG, { "content-type": "text/plain" })) as typeof fetch,
  });
  expect(ok).toEqual({ mimeType: "image/png", data: Buffer.from(PNG).toString("base64") });
  const never = (async () => {
    throw new Error("must not be called");
  }) as unknown as typeof fetch;
  for (const url of [
    "https://evil.example/v2/bot/message/1/content",
    "http://api-data.line.me/x",
    "https://user:pw@api-data.line.me/x",
    "not a url",
  ])
    expect(await fetchInboundImage({ ...base, url, fetchImpl: never })).toBeUndefined();
  // A refused redirect, an error status, a non-image and an oversized body are all nothing.
  expect(
    await fetchInboundImage({
      ...base,
      fetchImpl: (async () => {
        throw new TypeError("redirect");
      }) as unknown as typeof fetch,
    }),
  ).toBeUndefined();
  expect(
    await fetchInboundImage({
      ...base,
      fetchImpl: (async () => new Response("no", { status: 404 })) as typeof fetch,
    }),
  ).toBeUndefined();
  expect(
    await fetchInboundImage({
      ...base,
      fetchImpl: (async () => bytesResponse(new TextEncoder().encode("<html>"))) as typeof fetch,
    }),
  ).toBeUndefined();
  expect(
    await fetchInboundImage({
      ...base,
      maxBytes: 8,
      fetchImpl: (async () => bytesResponse(PNG)) as typeof fetch,
    }),
  ).toBeUndefined();
  expect(
    await fetchInboundImage({
      ...base,
      maxBytes: 8,
      fetchImpl: (async () =>
        bytesResponse(PNG.subarray(0, 8), { "content-length": "99999999" })) as typeof fetch,
    }),
  ).toBeUndefined();
});

const lineCredentials = {
  platform: "line" as const,
  channelSecret: "line_channel_secret",
  channelAccessToken: "line_access_token",
};
it("LINE: a direct picture is fetched by id from LINE's content host and delivered with the picture", async () => {
  const sink = collector();
  const diagnostics: string[] = [];
  const fetched: { url: string; auth: string }[] = [];
  const transport = createLineTransport(
    {
      connection: connection({
        credentials: lineCredentials,
        allowedUserIds: ["Ualice"],
        allowedChannelIds: ["Cgroup"],
        publicWebhookUrl: "https://channel-agent.example/api/channel-agent/bot-1",
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      onDiagnostic: (code: string) => diagnostics.push(code),
    },
    {
      now: () => 1_700_000_000_000,
      fetch: (async (url: string, init: RequestInit) => {
        fetched.push({ url, auth: (init.headers as Record<string, string>).authorization! });
        return bytesResponse(JPEG);
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  const event = (
    source: Record<string, unknown>,
    message: Record<string, unknown>,
    id: string,
  ) => ({
    type: "message",
    webhookEventId: id,
    timestamp: 1_700_000_000_000,
    replyToken: "tok",
    source,
    message,
  });
  const body = JSON.stringify({
    destination: "Ubot",
    events: [
      event(
        { type: "user", userId: "Ualice" },
        { id: "42", type: "image", contentProvider: { type: "line" } },
        "e1",
      ),
      // An external picture, a group picture and a stranger's picture are never fetched.
      event(
        { type: "user", userId: "Ualice" },
        { id: "43", type: "image", contentProvider: { type: "external" } },
        "e2",
      ),
      event(
        { type: "group", userId: "Ualice", groupId: "Cgroup" },
        { id: "44", type: "image", contentProvider: { type: "line" } },
        "e3",
      ),
      event(
        { type: "user", userId: "Umallory" },
        { id: "45", type: "image", contentProvider: { type: "line" } },
        "e4",
      ),
      // An id that is not digits is never put in an address.
      event(
        { type: "user", userId: "Ualice" },
        { id: "../x", type: "image", contentProvider: { type: "line" } },
        "e5",
      ),
    ],
  });
  const signature = createHmac("sha256", lineCredentials.channelSecret)
    .update(body)
    .digest("base64");
  await transport.handleWebhook!(
    new Request("https://channel-agent.invalid/api/channel-agent/bot-1", {
      method: "POST",
      body,
      headers: { "x-line-signature": signature },
    }),
  );
  await until(() => sink.deliveries.length === 1);
  expect(fetched).toEqual([
    { url: "https://api-data.line.me/v2/bot/message/42/content", auth: "Bearer line_access_token" },
  ]);
  expect(sink.deliveries[0]!.message).toMatchObject({
    eventId: "e1",
    text: "[image]",
    chatKind: "dm",
    images: [{ mimeType: "image/jpeg", data: Buffer.from(JPEG).toString("base64") }],
  });
  await transport.stop();
});
