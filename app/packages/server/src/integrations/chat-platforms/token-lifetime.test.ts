import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { collector, connection, json } from "./extra-test-support.js";
import { createFeishuTransport } from "./feishu.js";
import { createGoogleChatTransport } from "./google-chat.js";

// A token's lifetime counts from when it was asked for. A computer that
// sleeps while the request is in flight must not restart the lifetime when it wakes.
const START = 1_800_000_000_000;
const url = "https://channel-agent.invalid/api/channel-agent/bot-1";
const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({
  type: "pkcs8",
  format: "pem",
}) as string;

const platforms = [
  {
    name: "Feishu",
    lifetimeSeconds: 7200,
    code: "CHANNEL_FEISHU_AUTH_FAILED",
    channelId: "oc_group",
    isTokenRequest: (u: string) => u.endsWith("/tenant_access_token/internal"),
    tokenReply: { code: 0, tenant_access_token: "t-secret", expire: 7200 },
    create: (fetch: typeof globalThis.fetch, now: () => number) =>
      createFeishuTransport(
        {
          connection: connection({
            credentials: {
              platform: "feishu",
              appId: "cli_a",
              appSecret: "secret",
              verificationToken: "verify",
              encryptKey: "encrypt",
              region: "feishu",
            },
            allowedUserIds: ["ou_alice"],
            allowedChannelIds: ["oc_group"],
            publicWebhookUrl: url,
          }),
          directory: "/x",
          signal: new AbortController().signal,
          onMessage: collector().onMessage,
        },
        { fetch, now },
      ),
  },
  {
    name: "Google Chat",
    lifetimeSeconds: 3600,
    code: "CHANNEL_GOOGLE_CHAT_AUTH_FAILED",
    channelId: "spaces/room",
    isTokenRequest: (u: string) => u.includes("oauth2"),
    tokenReply: { access_token: "ya29.secret", expires_in: 3600 },
    create: (fetch: typeof globalThis.fetch, now: () => number) =>
      createGoogleChatTransport(
        {
          connection: connection({
            credentials: {
              platform: "google-chat",
              projectNumber: "1234567890",
              serviceAccountEmail: "bot@proj.iam.gserviceaccount.com",
              privateKey,
            },
            allowedUserIds: ["users/1"],
            allowedChannelIds: ["spaces/room"],
            publicWebhookUrl: url,
          }),
          directory: "/x",
          signal: new AbortController().signal,
          onMessage: collector().onMessage,
        },
        { fetch, now },
      ),
  },
];

describe.each(platforms)("$name access token lifetime", (platform) => {
  async function open(requestSeconds: number) {
    let clock = START;
    const counts = { tokens: 0, sends: 0 };
    const transport = platform.create(
      (async (u: string) => {
        if (platform.isTokenRequest(u)) {
          counts.tokens += 1;
          // Only the first request is slow, as when the computer slept during it.
          if (counts.tokens === 1) clock += requestSeconds * 1000;
          return json(platform.tokenReply);
        }
        counts.sends += 1;
        return json({ code: 0 });
      }) as unknown as typeof fetch,
      () => clock,
    );
    await transport.start();
    const send = () =>
      transport.notify!({ channelId: platform.channelId }, "hello", new AbortController().signal);
    return { counts, send, transport };
  }

  it("spends the lifetime on the time the request took", async () => {
    // Ten seconds of lifetime are left when the reply arrives: inside the renewal margin.
    const { counts, send, transport } = await open(platform.lifetimeSeconds - 10);
    await send();
    await send();
    expect(counts.tokens).toBe(2);
    await transport.stop();
  });

  it("refuses a token that expired while it was being requested", async () => {
    const { counts, send, transport } = await open(platform.lifetimeSeconds + 1);
    await expect(send()).rejects.toMatchObject({ code: platform.code });
    expect(counts.sends).toBe(0);
    await send();
    expect(counts.tokens).toBe(2);
    await transport.stop();
  });
});
