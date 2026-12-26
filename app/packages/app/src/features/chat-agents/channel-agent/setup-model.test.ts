import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  channelDiagnosticState,
  normalizePrivateKey,
  openChannelSetupForm,
  type ChannelSetupDependencies,
} from "./setup-model";
import type { ChannelAgentConnectionStatus } from "@getpaseo/protocol/channel-agent";

let deps: ChannelSetupDependencies;
beforeEach(() => {
  deps = {
    newId: () => "bot-1",
    load: vi.fn(async () => ({
      connections: [],
      providers: ["claude", "codex", "anthropic-api"],
      projects: [{ id: "project-1", name: "Example app" }],
    })),
    configure: vi.fn(async (config) => {
      const { credentials: _, ...publicConfig } = config;
      return { ...publicConfig, state: "online" };
    }),
    remove: vi.fn(async () => undefined),
  };
});
async function ready() {
  const model = openChannelSetupForm(deps, true);
  await model.refresh();
  model.open();
  model.setMode("project");
  model.setField("provider", "anthropic-api");
  model.setField("projectId", "project-1");
  model.setField("botToken", "123:secret");
  model.setField("userIds", "1234");
  model.setField("channelIds", "-123");
  return model;
}
describe("channel connection review", () => {
  it("replaces a saved identity while requiring new credentials and review", async () => {
    const model = await ready();
    model.review();
    await model.enable();
    const saved = model.getState().connections[0]!;
    model.replace(saved);
    expect(model.getState().draft.connectionId).toBe(saved.connectionId);
    expect(model.getState().draft.channelIds).toBe("-123");
    expect(model.getState().draft.botToken).toBe("");
    await model.enable();
    expect(deps.configure).toHaveBeenCalledOnce();
  });
  it("does not launch from opening or selecting a platform", async () => {
    const model = await ready();
    model.setPlatform("discord");
    model.setPlatform("telegram");
    expect(deps.configure).not.toHaveBeenCalled();
    expect(model.getState().draft.botToken).toBe("123:secret");
  });
  it("requires review and invalidates approval after an edit", async () => {
    const model = await ready();
    await model.enable();
    expect(deps.configure).not.toHaveBeenCalled();
    model.review();
    expect(model.getState().reviewed).not.toBeNull();
    model.setField("channelIds", "-456");
    await model.enable();
    expect(deps.configure).not.toHaveBeenCalled();
    model.review();
    await model.enable();
    expect(deps.configure).toHaveBeenCalledOnce();
    expect(model.getState().draft.botToken).toBe("");
    expect(model.getState().connections).toHaveLength(1);
  });
  it("retains private drafts on cancellation and per-platform switching", async () => {
    const model = await ready();
    model.cancel();
    model.open();
    expect(model.getState().draft.botToken).toBe("123:secret");
    model.setPlatform("discord");
    model.setField("applicationId", "discord-app");
    model.setPlatform("telegram");
    expect(model.getState().draft.botToken).toBe("123:secret");
    model.setPlatform("discord");
    expect(model.getState().draft.applicationId).toBe("discord-app");
  });
  it("denies empty grants and unavailable projects/providers", async () => {
    const model = await ready();
    model.setField("userIds", "");
    model.review();
    expect(model.getState().reviewed).toBeNull();
    model.setField("userIds", "1234");
    model.setMode("project");
    model.setField("projectId", "missing");
    model.review();
    expect(model.getState().error).toContain("CHANNEL_PROJECT_UNAVAILABLE");
    model.setField("projectId", "project-1");
    model.setField("provider", "missing");
    model.review();
    expect(model.getState().error).toContain("CHANNEL_PROVIDER_UNAVAILABLE");
  });
  it("only enables the exact reviewed project and people", async () => {
    const model = await ready();
    model.setMode("project");
    model.setField("projectId", "project-1");
    model.setField("provider", "anthropic-api");
    model.setField("userIds", "1234,5678");
    model.review();
    await model.enable();
    expect(deps.configure).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "project",
        projectId: "project-1",
        provider: "anthropic-api",
        allowedUserIds: ["1234", "5678"],
      }),
    );
  });
  it("keeps drafts and redacts raw errors for retry", async () => {
    vi.mocked(deps.configure).mockRejectedValue(new Error("Bearer secret /Users/private/key"));
    const model = await ready();
    model.review();
    await model.enable();
    expect(model.getState().draft.botToken).toBe("123:secret");
    expect(model.getState().error).toContain("CHANNEL_CONFIGURE_FAILED");
    expect(model.getState().error).not.toContain("Bearer");
  });
  it("suppresses stale save responses after disconnection and prevents duplicate submits", async () => {
    let resolve!: (value: ChannelAgentConnectionStatus) => void;
    vi.mocked(deps.configure).mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const model = await ready();
    model.review();
    const saving = model.enable();
    await model.enable();
    expect(deps.configure).toHaveBeenCalledOnce();
    const config = model.getState().reviewed!;
    model.setOnline(false);
    const { credentials: _, ...publicConfig } = config;
    resolve({ ...publicConfig, state: "online" });
    await saving;
    expect(model.getState().connections).toEqual([]);
    expect(model.getState().draft.botToken).toBe("123:secret");
  });
  it("ignores late reads after close", async () => {
    let resolve!: (value: Awaited<ReturnType<ChannelSetupDependencies["load"]>>) => void;
    vi.mocked(deps.load).mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const model = openChannelSetupForm(deps, true);
    const loading = model.refresh();
    model.close();
    resolve({ connections: [], providers: ["claude"], projects: [] });
    await loading;
    expect(model.getState().providers).toEqual([]);
  });
});
describe("subscription-backed providers", () => {
  it.each(["claude", "codex"])(
    "reviews a bot bound to the %s subscription login",
    async (provider) => {
      const model = await ready();
      model.setField("provider", provider);
      model.review();
      expect(model.getState().error).toBeNull();
      expect(model.getState().reviewed).not.toBeNull();
    },
  );
});
describe("the provider a new connection starts on", () => {
  it("starts on the first available provider", async () => {
    const model = openChannelSetupForm(deps, true);
    await model.refresh();
    model.open();
    expect(model.getState().draft.provider).toBe(model.getState().providers[0]);
  });
});

describe("ADR-0196 platforms", () => {
  async function open(platform: Parameters<ReturnType<typeof openChannelSetupForm>["open"]>[0]) {
    const model = openChannelSetupForm(deps, true);
    await model.refresh();
    model.open(platform);
    model.setField("provider", "anthropic-api");
    model.setField("userIds", "u1");
    model.setField("channelIds", "c1");
    return model;
  }
  it("builds Matrix and Mattermost credentials", async () => {
    const matrix = await open("matrix");
    matrix.setField("homeserverUrl", "https://matrix.example.org");
    matrix.setField("matrixUserId", "@bot:example.org");
    matrix.setField("accessToken", "syt_synthetic");
    matrix.review();
    expect(matrix.getState().error).toBeNull();
    expect(matrix.getState().reviewed?.credentials.platform).toBe("matrix");
    const mattermost = await open("mattermost");
    mattermost.setField("serverUrl", "http://insecure.example.org");
    mattermost.setField("botToken", "tok");
    mattermost.review();
    expect(mattermost.getState().error).toContain("CHANNEL_CONFIG_INVALID");
    mattermost.setField("serverUrl", "https://chat.example.org");
    mattermost.review();
    expect(mattermost.getState().reviewed).not.toBeNull();
  });
  it("builds Email credentials with defaults, and strips spaces from an app password", async () => {
    const email = await open("email");
    email.setField("mailAddress", "agent@example.org");
    email.setField("mailPassword", "abcd efgh ijkl mnop");
    email.setField("imapHost", "imap.example.org");
    email.setField("smtpHost", "smtp.example.org");
    email.review();
    expect(email.getState().error).toBeNull();
    expect(email.getState().reviewed?.credentials).toEqual({
      platform: "email",
      address: "agent@example.org",
      username: "agent@example.org",
      password: "abcdefghijklmnop",
      imapHost: "imap.example.org",
      imapPort: 993,
      smtpHost: "smtp.example.org",
      smtpPort: 465,
    });
    email.setField("imapPort", "143");
    email.setField("smtpPort", "587");
    email.review();
    expect(email.getState().reviewed?.credentials).toMatchObject({
      imapPort: 143,
      smtpPort: 587,
      imapSecurity: "starttls",
      smtpSecurity: "starttls",
    });
    email.setField("imapHost", "localhost");
    email.review();
    expect(email.getState().reviewed).toBeNull();
  });
  it("builds SMS credentials with the number cleaned and requires the callback", async () => {
    const sms = await open("sms");
    sms.setField("smsAccountSid", `AC${"a".repeat(32)}`);
    sms.setField("smsAuthToken", "token");
    sms.setField("smsNumber", "+1 (555) 000-1111");
    sms.review();
    expect(sms.getState().reviewed).toBeNull();
    sms.setField("publicWebhookUrl", "https://example.org/api/channel-agent/bot-1");
    sms.review();
    expect(sms.getState().reviewed?.credentials).toEqual({
      platform: "sms",
      accountSid: `AC${"a".repeat(32)}`,
      authToken: "token",
      phoneNumber: "+15550001111",
    });
  });
  it("builds LINE credentials and requires the callback", async () => {
    const line = await open("line");
    line.setField("channelSecret", "secret");
    line.setField("channelAccessToken", "token");
    line.review();
    expect(line.getState().reviewed).toBeNull();
    line.setField("publicWebhookUrl", "https://example.org/api/channel-agent/bot-1");
    line.review();
    expect(line.getState().reviewed?.credentials).toEqual({
      platform: "line",
      channelSecret: "secret",
      channelAccessToken: "token",
    });
  });
  it("builds Webex credentials and requires the callback", async () => {
    const webex = await open("webex");
    webex.setField("botToken", "token");
    webex.setField("webexWebhookSecret", "secret");
    webex.setField("publicWebhookUrl", "https://example.org/api/channel-agent/bot-1");
    webex.review();
    expect(webex.getState().reviewed?.credentials).toEqual({
      platform: "webex",
      botToken: "token",
      webhookSecret: "secret",
    });
  });
  it("builds Zulip credentials and refuses a plain http server", async () => {
    const zulip = await open("zulip");
    zulip.setField("serverUrl", "http://zulip.example.org");
    zulip.setField("zulipEmail", " bot@zulip.example.org ");
    zulip.setField("zulipApiKey", "key");
    zulip.review();
    expect(zulip.getState().reviewed).toBeNull();
    zulip.setField("serverUrl", "https://zulip.example.org");
    zulip.review();
    expect(zulip.getState().reviewed?.credentials).toEqual({
      platform: "zulip",
      serverUrl: "https://zulip.example.org",
      email: "bot@zulip.example.org",
      apiKey: "key",
    });
  });
  it("builds Rocket.Chat credentials and refuses a plain http server", async () => {
    const rocket = await open("rocketchat");
    rocket.setField("serverUrl", "http://chat.example.org");
    rocket.setField("rcUserId", " abc123 ");
    rocket.setField("rcAuthToken", "token");
    rocket.review();
    expect(rocket.getState().reviewed).toBeNull();
    rocket.setField("serverUrl", "https://chat.example.org");
    rocket.review();
    expect(rocket.getState().reviewed?.credentials).toEqual({
      platform: "rocketchat",
      serverUrl: "https://chat.example.org",
      userId: "abc123",
      authToken: "token",
    });
  });
  it("builds Feishu credentials, defaults the region and requires the callback", async () => {
    const feishu = await open("feishu");
    feishu.setField("feishuAppId", " cli_a ");
    feishu.setField("feishuAppSecret", "s");
    feishu.setField("feishuVerificationToken", "v");
    feishu.setField("feishuEncryptKey", "e");
    feishu.review();
    expect(feishu.getState().reviewed).toBeNull();
    feishu.setField("publicWebhookUrl", "https://example.org/api/channel-agent/bot-1");
    feishu.review();
    expect(feishu.getState().reviewed?.credentials).toEqual({
      platform: "feishu",
      appId: "cli_a",
      appSecret: "s",
      verificationToken: "v",
      encryptKey: "e",
      region: "feishu",
    });
  });
  it("builds Feishu websocket credentials with no callback, token or encrypt key", async () => {
    const feishu = await open("feishu");
    feishu.setField("feishuAppId", "cli_a");
    feishu.setField("feishuAppSecret", "s");
    feishu.setField("feishuMode", " WebSocket ");
    feishu.review();
    expect(feishu.getState().reviewed?.credentials).toEqual({
      platform: "feishu",
      appId: "cli_a",
      appSecret: "s",
      region: "feishu",
      connectionMode: "websocket",
    });
    expect(feishu.getState().reviewed?.publicWebhookUrl).toBeUndefined();
  });
  it("builds DingTalk credentials and needs no callback", async () => {
    const ding = await open("dingtalk");
    ding.setField("dingClientId", " dingapp123 ");
    ding.setField("dingClientSecret", "secret");
    ding.review();
    expect(ding.getState().reviewed?.credentials).toEqual({
      platform: "dingtalk",
      clientId: "dingapp123",
      clientSecret: "secret",
    });
  });
  it("builds IRC credentials with a default port and optional passwords", async () => {
    const irc = await open("irc");
    irc.setField("ircServer", " irc.libera.chat ");
    irc.setField("ircNick", "amble");
    irc.review();
    expect(irc.getState().reviewed?.credentials).toEqual({
      platform: "irc",
      server: "irc.libera.chat",
      port: 6697,
      nickname: "amble",
    });
    irc.setField("ircNickservPassword", "pw");
    irc.review();
    expect(irc.getState().reviewed?.credentials).toMatchObject({ nickservPassword: "pw" });
  });
  it("requires the callback for Google Chat and WhatsApp Cloud", async () => {
    const whatsapp = await open("whatsapp-cloud");
    whatsapp.setField("phoneNumberId", "123456789012");
    whatsapp.setField("accessToken", "a");
    whatsapp.setField("appSecret", "b");
    whatsapp.setField("verifyToken", "c");
    whatsapp.review();
    expect(whatsapp.getState().reviewed).toBeNull();
    whatsapp.setField("publicWebhookUrl", "https://example.org/api/channel-agent/bot-1");
    whatsapp.review();
    expect(whatsapp.getState().reviewed?.publicWebhookUrl).toContain("/bot-1");
  });
  it("rebuilds a one-line Google service key into PEM", async () => {
    const body = "A".repeat(150);
    const pem = normalizePrivateKey(`-----BEGIN PRIVATE KEY-----${body}-----END PRIVATE KEY-----`);
    expect(pem.split(String.fromCharCode(10))[1]).toHaveLength(64);
    const escaped = `-----BEGIN PRIVATE KEY-----${"\\"}n${body}${"\\"}n-----END PRIVATE KEY-----`;
    expect(normalizePrivateKey(escaped)).toBe(pem);
    const chat = await open("google-chat");
    chat.setField("projectNumber", "123456789012");
    chat.setField("serviceAccountEmail", "bot@p.iam.gserviceaccount.com");
    chat.setField("privateKey", `-----BEGIN PRIVATE KEY-----${body}-----END PRIVATE KEY-----`);
    chat.setField("publicWebhookUrl", "https://example.org/api/channel-agent/bot-1");
    chat.review();
    expect(chat.getState().reviewed?.platform).toBe("google-chat");
  });
  it("leaves text that is not a wrapped service key as it was", () => {
    const begin = "-----BEGIN PRIVATE KEY-----";
    const end = "-----END PRIVATE KEY-----";
    expect(normalizePrivateKey("  not a key  ")).toBe("not a key");
    expect(normalizePrivateKey(`${begin}AAAA`)).toBe(`${begin}AAAA`);
    expect(normalizePrivateKey(`${begin}${end}`)).toBe(`${begin}${end}`);
    expect(normalizePrivateKey(`${begin} AAAA BBBB ${end}`)).toBe(`${begin}\nAAAABBBB\n${end}\n`);
  });
  it("explains a failed enable without blaming the version and names callback states", async () => {
    const model = await open("mattermost");
    model.setField("serverUrl", "https://chat.example.org");
    model.setField("botToken", "tok");
    model.review();
    vi.mocked(deps.configure).mockRejectedValue(new Error("x"));
    await model.enable();
    expect(model.getState().error).not.toContain("older");
    expect(model.getState().error).toContain("CHANNEL_CONFIGURE_FAILED");
    expect(channelDiagnosticState("CHANNEL_GOOGLE_CHAT_CALLBACK_REQUIRED")).toBe(
      "callbackRequired",
    );
    expect(channelDiagnosticState("CHANNEL_WHATSAPP_AWAITING_CALLBACK")).toBe("awaitingCallback");
    expect(channelDiagnosticState("CHANNEL_MATRIX_AUTH_FAILED")).toBeNull();
    expect(channelDiagnosticState(undefined)).toBeNull();
  });
});
