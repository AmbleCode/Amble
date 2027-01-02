import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ChannelAgentConnectionConfigSchema,
  ChannelAgentConnectionStatusSchema,
  ChannelPairingApproveRequestSchema,
  ChannelTopicsEnsureResponseSchema,
  ChannelTopicsRenameRequestSchema,
} from "./channel-agent.js";
import { ServerInfoStatusPayloadSchema, SessionInboundMessageSchema } from "./messages.js";

const config = {
  connectionId: "bot-1",
  platform: "telegram",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["1234"],
  allowedChannelIds: ["-4567"],
  enabled: true,
  credentials: { platform: "telegram", botToken: "123:secret" },
};
describe("channel bot grants", () => {
  it("accepts explicitly scoped general chat", () =>
    expect(ChannelAgentConnectionConfigSchema.parse(config)).toEqual(config));
  // Provider qualification for general chat moved to the host (ADR-0097 addendum), so the schema
  // no longer rejects a non-claude provider id.
  it.each([
    { allowedUserIds: [] },
    { allowedChannelIds: [] },
    { allowedUserIds: ["1234", "1234"] },
    { projectId: "project-1" },
    { mode: "project", projectId: null },
    { credentials: { platform: "discord", botToken: "secret", applicationId: "app" } },
    { credentials: { platform: "telegram", botToken: "secret\r\nAuthorization:evil" } },
  ])("rejects invalid or broadened grants %#", (patch) =>
    expect(ChannelAgentConnectionConfigSchema.safeParse({ ...config, ...patch }).success).toBe(
      false,
    ),
  );
  it("accepts per-chat and per-topic sender rules that only narrow the approved senders", () => {
    const narrowed = {
      ...config,
      allowedUserIds: ["1234", "99"],
      senderRules: [{ channelId: "-4567", topicId: "12", userIds: ["99"] }],
      replyAnchor: true,
    };
    expect(ChannelAgentConnectionConfigSchema.parse(narrowed)).toEqual(narrowed);
  });
  it.each([
    { senderRules: [{ channelId: "-4567", userIds: ["555"] }] },
    { senderRules: [{ channelId: "-1", userIds: ["1234"] }] },
    {
      senderRules: [
        { channelId: "-4567", topicId: "3", userIds: ["1234"] },
        { channelId: "-4567", topicId: "3", userIds: ["1234"] },
      ],
    },
    { senderRules: [{ channelId: "-4567", topicId: "x", userIds: ["1234"] }] },
    { senderRules: [{ channelId: "-4567", userIds: [] }] },
  ])("rejects sender rules that widen, duplicate or name an unapproved chat %#", (patch) =>
    expect(ChannelAgentConnectionConfigSchema.safeParse({ ...config, ...patch }).success).toBe(
      false,
    ),
  );
  it("lets approvers only be approved senders", () => {
    const base = { ...config, allowedUserIds: ["1234", "99"] };
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({ ...base, approverUserIds: ["99"] }).success,
    ).toBe(true);
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({ ...base, approverUserIds: ["7"] }).success,
    ).toBe(false);
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({ ...base, approverUserIds: ["99", "99"] })
        .success,
    ).toBe(false);
  });
  it("lets a restart owner only be an approved sender who is not a bot", () => {
    const base = { ...config, allowedUserIds: ["1234", "99"] };
    const parse = (extra: object) =>
      ChannelAgentConnectionConfigSchema.safeParse({ ...base, ...extra }).success;
    expect(parse({ ownerUserIds: ["99"] })).toBe(true);
    expect(parse({ ownerUserIds: ["7"] })).toBe(false);
    expect(parse({ ownerUserIds: ["99", "99"] })).toBe(false);
    expect(parse({ ownerUserIds: ["99"], botUserIds: ["99"] })).toBe(false);
  });
  it("takes Feishu websocket mode without a callback, token or encrypt key, and webhook mode only with them", () => {
    const feishu = {
      ...config,
      platform: "feishu",
      credentials: { platform: "feishu", appId: "cli_a", appSecret: "s" },
    };
    const parse = (extra: object, credentials: object = {}) =>
      ChannelAgentConnectionConfigSchema.safeParse({
        ...feishu,
        ...extra,
        credentials: { ...feishu.credentials, ...credentials },
      }).success;
    expect(parse({}, { connectionMode: "websocket" })).toBe(true);
    expect(parse({})).toBe(false);
    expect(
      parse(
        { publicWebhookUrl: "https://x.example/api/channel-agent/bot-1" },
        { verificationToken: "v", encryptKey: "e" },
      ),
    ).toBe(true);
    expect(
      parse({ publicWebhookUrl: "https://x.example/api/channel-agent/bot-1" }, { encryptKey: "e" }),
    ).toBe(false);
  });
  it("keeps sender rules and reply anchors Telegram-only", () =>
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({
        ...config,
        platform: "discord",
        credentials: { platform: "discord", botToken: "secret", applicationId: "app" },
        replyAnchor: true,
      }).success,
    ).toBe(false));
  it("requires explicit HTTPS callback and fixed tenant for Teams", () => {
    const teams = {
      ...config,
      platform: "microsoft-teams",
      credentials: {
        platform: "microsoft-teams",
        appId: "d2719ba8-bd60-49d4-8095-1721f384cb28",
        tenantId: "1d23567c-4543-4922-9de7-31b61bc63013",
        appPassword: "secret",
      },
    };
    expect(ChannelAgentConnectionConfigSchema.safeParse(teams).success).toBe(false);
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({
        ...teams,
        publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
      }).success,
    ).toBe(true);
    for (const publicWebhookUrl of [
      "http://bot.example",
      "https://user:secret@bot.example",
      "https://bot.example?token=secret",
      "https://bot.example#secret",
    ]) {
      expect(
        ChannelAgentConnectionConfigSchema.safeParse({ ...teams, publicWebhookUrl }).success,
      ).toBe(false);
    }
  });
  it("accepts the new platforms with scoped credentials and rejects loose ones", () => {
    const base = { ...config, allowedUserIds: ["u"], allowedChannelIds: ["c"] };
    const key = `-----BEGIN PRIVATE KEY-----
${"A".repeat(120)}
-----END PRIVATE KEY-----
`;
    const callback = "https://bot.example/api/channel-agent/bot-1";
    const good = [
      {
        platform: "matrix",
        credentials: {
          platform: "matrix",
          homeserverUrl: "https://matrix.example.org",
          userId: "@bot:example.org",
          accessToken: "syt_secret",
        },
      },
      {
        platform: "mattermost",
        credentials: {
          platform: "mattermost",
          serverUrl: "https://mm.example.org/chat",
          botToken: "secret",
        },
      },
      {
        platform: "google-chat",
        publicWebhookUrl: callback,
        credentials: {
          platform: "google-chat",
          projectNumber: "1234567890",
          serviceAccountEmail: "bot@p.iam.gserviceaccount.com",
          privateKey: key,
        },
      },
      {
        platform: "whatsapp-cloud",
        publicWebhookUrl: callback,
        credentials: {
          platform: "whatsapp-cloud",
          phoneNumberId: "123456789",
          accessToken: "a",
          appSecret: "b",
          verifyToken: "c",
        },
      },
      {
        platform: "email",
        credentials: {
          platform: "email",
          address: "agent@example.org",
          username: "agent@example.org",
          password: "app-password",
          imapHost: "imap.example.org",
          smtpHost: "smtp.example.org",
        },
      },
      {
        platform: "email",
        credentials: {
          platform: "email",
          address: "agent@example.org",
          username: "agent@example.org",
          password: "app-password",
          imapHost: "imap.example.org",
          imapPort: 143,
          imapSecurity: "starttls",
          smtpHost: "smtp.example.org",
          smtpPort: 587,
          smtpSecurity: "starttls",
        },
      },
      {
        platform: "sms",
        allowedChannelIds: [],
        publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
        credentials: {
          platform: "sms",
          accountSid: `AC${"a".repeat(32)}`,
          authToken: "token",
          phoneNumber: "+15550001111",
        },
      },
      {
        platform: "line",
        publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
        credentials: { platform: "line", channelSecret: "s", channelAccessToken: "t" },
      },
      {
        platform: "webex",
        publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
        credentials: { platform: "webex", botToken: "t", webhookSecret: "s" },
      },
      {
        platform: "zulip",
        credentials: {
          platform: "zulip",
          serverUrl: "https://zulip.example.org",
          email: "bot-bot@zulip.example.org",
          apiKey: "k",
        },
      },
      {
        platform: "rocketchat",
        credentials: {
          platform: "rocketchat",
          serverUrl: "https://chat.example.org",
          userId: "abc123",
          authToken: "t",
        },
      },
      {
        platform: "feishu",
        publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
        credentials: {
          platform: "feishu",
          appId: "cli_a",
          appSecret: "s",
          verificationToken: "v",
          encryptKey: "e",
          region: "lark",
        },
      },
      {
        platform: "dingtalk",
        credentials: {
          platform: "dingtalk",
          clientId: "dingapp123",
          clientSecret: "s",
        },
      },
      {
        platform: "irc",
        allowedChannelIds: ["#ops"],
        credentials: {
          platform: "irc",
          server: "irc.libera.chat",
          nickname: "amble",
        },
      },
    ];
    for (const patch of good)
      expect(ChannelAgentConnectionConfigSchema.safeParse({ ...base, ...patch }).success).toBe(
        true,
      );
    const [matrix, , google, whatsapp] = good as [
      (typeof good)[0],
      unknown,
      (typeof good)[2],
      (typeof good)[3],
    ];
    const bad = [
      { ...matrix, credentials: { ...matrix.credentials, homeserverUrl: "http://matrix.example" } },
      {
        ...matrix,
        credentials: { ...matrix.credentials, homeserverUrl: "https://u:p@matrix.example" },
      },
      { ...matrix, credentials: { ...matrix.credentials, userId: "bot" } },
      { ...google, publicWebhookUrl: undefined },
      { ...google, publicWebhookUrl: "https://bot.example/api/channel-agent/other" },
      { ...google, credentials: { ...google.credentials, privateKey: "not a key" } },
      { ...whatsapp, publicWebhookUrl: undefined },
      { ...whatsapp, credentials: { ...whatsapp.credentials, phoneNumberId: "abc" } },
      { ...matrix, platform: "telegram" },
      {
        platform: "email",
        credentials: {
          platform: "email",
          address: "not an address",
          username: "u",
          password: "p",
          imapHost: "imap.example.org",
          smtpHost: "smtp.example.org",
        },
      },
      {
        platform: "email",
        credentials: {
          platform: "email",
          address: "agent@example.org",
          username: "u",
          password: "p",
          imapHost: "localhost",
          smtpHost: "smtp.example.org",
        },
      },
      {
        platform: "email",
        credentials: {
          platform: "email",
          address: "agent@example.org",
          username: "u",
          password: "p",
          imapHost: "imap.example.org",
          smtpHost: "smtp.example.org",
          smtpSecurity: "none",
        },
      },
      {
        platform: "sms",
        publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
        credentials: {
          platform: "sms",
          accountSid: "ACshort",
          authToken: "token",
          phoneNumber: "+15550001111",
        },
      },
      {
        platform: "sms",
        publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
        credentials: {
          platform: "sms",
          accountSid: `AC${"a".repeat(32)}`,
          authToken: "token",
          phoneNumber: "5550001111",
        },
      },
      {
        platform: "line",
        credentials: { platform: "line", channelSecret: "s", channelAccessToken: "t" },
      },
      {
        platform: "webex",
        publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
        credentials: { platform: "webex", botToken: "t" },
      },
      {
        platform: "zulip",
        credentials: {
          platform: "zulip",
          serverUrl: "http://zulip.example.org",
          email: "bot@x.org",
          apiKey: "k",
        },
      },
      {
        platform: "rocketchat",
        credentials: {
          platform: "rocketchat",
          serverUrl: "https://u:p@chat.example.org",
          userId: "abc123",
          authToken: "t",
        },
      },
      {
        platform: "feishu",
        publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
        credentials: {
          platform: "feishu",
          appId: "cli_a",
          appSecret: "s",
          verificationToken: "v",
          region: "feishu",
        },
      },
      {
        platform: "dingtalk",
        credentials: {
          platform: "dingtalk",
          clientId: "dingapp123",
        },
      },
      {
        platform: "irc",
        credentials: {
          platform: "irc",
          server: "localhost",
          nickname: "amble",
        },
      },
    ];
    for (const patch of bad)
      expect(ChannelAgentConnectionConfigSchema.safeParse({ ...base, ...patch }).success).toBe(
        false,
      );
  });
  it("never admits credentials into a status response", () => {
    expect(
      ChannelAgentConnectionStatusSchema.safeParse({ ...config, state: "online" }).success,
    ).toBe(false);
    const { credentials: _, ...publicConfig } = config;
    expect(
      ChannelAgentConnectionStatusSchema.safeParse({ ...publicConfig, state: "starting" }).success,
    ).toBe(true);
  });
});

describe("chat access policy fields (ADR-0202)", () => {
  const parse = (patch: object) =>
    ChannelAgentConnectionConfigSchema.safeParse({ ...config, ...patch });
  it("keeps a config without the new fields exactly as before", () => {
    const parsed = ChannelAgentConnectionConfigSchema.parse(config);
    expect(parsed).not.toHaveProperty("dmPolicy");
    expect(parsed).not.toHaveProperty("groupPolicy");
  });
  it("has no open policy", () => {
    expect(parse({ dmPolicy: "open" }).success).toBe(false);
    expect(parse({ groupPolicy: "open" }).success).toBe(false);
    expect(parse({ dmPolicy: "pairing", groupPolicy: "disabled" }).success).toBe(true);
  });
  it("allows empty lists only under pairing", () => {
    const empty = { allowedUserIds: [], allowedChannelIds: [] };
    expect(parse(empty).success).toBe(false);
    expect(parse({ ...empty, dmPolicy: "pairing" }).success).toBe(true);
    expect(parse({ ...empty, dmPolicy: "disabled" }).success).toBe(false);
  });
  it("accepts sender rules on every platform but topics only on Telegram", () => {
    const matrix = {
      ...config,
      platform: "matrix",
      credentials: {
        platform: "matrix",
        homeserverUrl: "https://m.example.org",
        userId: "@a:example.org",
        accessToken: "t",
      },
      allowedUserIds: ["@a:x", "@b:x"],
      allowedChannelIds: ["!r:x"],
    };
    const rule = { channelId: "!r:x", userIds: ["@b:x"] };
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({ ...matrix, senderRules: [rule] }).success,
    ).toBe(true);
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({
        ...matrix,
        senderRules: [{ ...rule, topicId: "1" }],
      }).success,
    ).toBe(false);
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({ ...matrix, replyAnchor: true }).success,
    ).toBe(false);
  });
  it("requires marked bots to be approved senders, once each", () => {
    expect(parse({ botUserIds: ["1234"] }).success).toBe(true);
    expect(parse({ botUserIds: ["other"] }).success).toBe(false);
    expect(parse({ botUserIds: ["1234", "1234"] }).success).toBe(false);
  });
  it("keeps home channels to approved chats, and to approved people on WhatsApp", () => {
    expect(parse({ homeChannelIds: ["-4567"] }).success).toBe(true);
    expect(parse({ homeChannelIds: ["-9999"] }).success).toBe(false);
    expect(parse({ homeChannelIds: ["-4567", "-4567"] }).success).toBe(false);
    const whatsapp = {
      ...config,
      platform: "whatsapp-cloud",
      credentials: {
        platform: "whatsapp-cloud",
        phoneNumberId: "123456789",
        accessToken: "a",
        appSecret: "b",
        verifyToken: "c",
      },
      allowedUserIds: ["15551234567"],
      allowedChannelIds: ["123456789"],
      publicWebhookUrl: "https://example.org/api/channel-agent/bot-1",
    };
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({ ...whatsapp, homeChannelIds: ["15551234567"] })
        .success,
    ).toBe(true);
    expect(
      ChannelAgentConnectionConfigSchema.safeParse({ ...whatsapp, homeChannelIds: ["123456789"] })
        .success,
    ).toBe(false);
  });
  it("lets status carry a pending pairing count", () => {
    const { credentials: _credentials, ...rest } = config;
    expect(
      ChannelAgentConnectionStatusSchema.safeParse({
        ...rest,
        state: "online",
        pendingPairingCount: 2,
      }).success,
    ).toBe(true);
  });
  it("accepts only well-formed pairing codes", () => {
    const request = (code: string) =>
      ChannelPairingApproveRequestSchema.safeParse({
        type: "channel.agent.pairing.approve.request",
        requestId: "r1",
        connectionId: "bot-1",
        code,
      }).success;
    expect(request("ABCD2345")).toBe(true);
    expect(request("abcd2345")).toBe(true);
    expect(request("ABCD234O")).toBe(false);
    expect(request("ABCD234")).toBe(false);
  });
});

describe("Telegram forum topic RPCs (ADR-0205)", () => {
  const rename = {
    type: "channel.agent.topics.rename.request",
    requestId: "r1",
    connectionId: "bot-1",
    chatId: "-1001",
    threadId: 7,
    name: "Plans",
  };
  it("accepts a well-formed request and refuses bad chat ids, names and topic ids", () => {
    expect(ChannelTopicsRenameRequestSchema.safeParse(rename).success).toBe(true);
    expect(SessionInboundMessageSchema.safeParse(rename).success).toBe(true);
    for (const patch of [{ chatId: "@group" }, { name: "" }, { name: "a\nb" }, { threadId: 0 }])
      expect(ChannelTopicsRenameRequestSchema.safeParse({ ...rename, ...patch }).success).toBe(
        false,
      );
  });
  it("carries only fixed diagnostic codes on failure", () => {
    const payload = { requestId: "r1", connectionId: "bot-1", outcome: "failed" };
    const parse = (code: string) =>
      ChannelTopicsEnsureResponseSchema.safeParse({
        type: "channel.agent.topics.ensure.response",
        payload: { ...payload, code },
      }).success;
    expect(parse("CHANNEL_TELEGRAM_TOPICS_DISABLED")).toBe(true);
    expect(parse("Bad Request: token 123:abc")).toBe(false);
  });
  it("is an optional server feature an older peer can omit", () => {
    const parsed = ServerInfoStatusPayloadSchema.safeParse({
      status: "server_info",
      serverId: "s",
      features: {},
    });
    if (parsed.success) expect(parsed.data.features?.channelAgentTelegramTopics).toBeUndefined();
  });
});

describe("channel agent private key field", () => {
  const accepts = (value: string) =>
    ChannelAgentConnectionConfigSchema.safeParse({
      ...config,
      platform: "google-chat",
      allowedUserIds: ["u"],
      allowedChannelIds: ["c"],
      publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
      credentials: {
        platform: "google-chat",
        projectNumber: "1234567890",
        serviceAccountEmail: "bot@p.iam.gserviceaccount.com",
        privateKey: value,
      },
    }).success;
  const dashes = "-".repeat(5);
  const begin = `${dashes}BEGIN PRIVATE KEY${dashes}`;
  const end = `${dashes}END PRIVATE KEY${dashes}`;
  // Filler in the accepted alphabet, not key material.
  const body = "Ab0+/=".repeat(30);
  const wrap = (first: string, middle: string, last: string) => `${first}\n${middle}\n${last}`;

  it("accepts a wrapped body with or without trailing whitespace", () => {
    expect(accepts(wrap(begin, body, end))).toBe(true);
    expect(accepts(`${wrap(begin, body, end)}\n`)).toBe(true);
  });

  it("rejects anything that is not exactly one wrapped body", () => {
    const bad = [
      "not a key",
      body,
      wrap(begin, "", end),
      wrap(begin, `${body}!`, end),
      ` ${wrap(begin, body, end)}`,
      `${wrap(begin, body, end)}x`,
      wrap(begin.slice(1), body, end),
      wrap(begin, body, end.slice(0, -1)),
      wrap(begin.replace("PRIVATE", "RSA PRIVATE"), body, end),
      wrap(begin.toLowerCase(), body, end),
    ];
    for (const value of bad) expect(accepts(value)).toBe(false);
  });
});

describe("channel agent source", () => {
  it("holds no literal PEM markers for app bundles to carry", () => {
    const source = readFileSync(new URL("./channel-agent.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/-{5}(?:BEGIN|END) /);
  });
});

describe("iMessage server address", () => {
  const imessage = (serverUrl: string) =>
    ChannelAgentConnectionConfigSchema.safeParse({
      ...config,
      platform: "imessage",
      allowedUserIds: ["+15551234567"],
      allowedChannelIds: [],
      credentials: { platform: "imessage", serverUrl, password: "secret" },
    }).success;
  it.each([
    "https://bluebubbles.example.com",
    "http://localhost:1234",
    "http://192.168.1.20:1234",
    "http://100.101.102.103:1234",
    "http://mac.local:1234",
  ])("accepts %s", (url) => expect(imessage(url)).toBe(true));
  it.each([
    "http://bluebubbles.example.com",
    "http://8.8.8.8:1234",
    "https://user:pass@bluebubbles.example.com",
    "https://bluebubbles.example.com?password=x",
  ])("refuses %s", (url) => expect(imessage(url)).toBe(false));
});
