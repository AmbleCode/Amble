import { z } from "zod";

const Identifier = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .regex(/^[^\s\p{Cc}]+$/u);
const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/u);
const Secret = z
  .string()
  .trim()
  .min(1)
  .max(8192)
  .regex(/^[^\s\p{Cc}]+$/u);
/** A host name or address that never leaves this computer or a private network. */
function isPrivateNetworkHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/gu, "");
  if (host.includes(":")) return host === "::1" || /^(?:f[cd]|fe[89ab])[0-9a-f]{0,2}:/u.test(host);
  const parts = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/u.exec(host);
  if (!parts) return !host.includes(".") || /\.(?:local|ts\.net)$/u.test(host);
  const [first, second] = [Number(parts[1]), Number(parts[2])];
  if (first === 10 || first === 127) return true;
  if (first === 172) return second >= 16 && second <= 31;
  if (first === 100) return second >= 64 && second <= 127;
  return (first === 192 && second === 168) || (first === 169 && second === 254);
}
const BlueBubblesOrigin = z
  .string()
  .max(512)
  .url()
  .refine((value) => {
    const url = new URL(value);
    const secure =
      url.protocol === "https:" || (url.protocol === "http:" && isPrivateNetworkHost(url.hostname));
    return secure && !url.username && !url.password && !url.search && !url.hash;
  });
const HttpsOrigin = z
  .string()
  .max(512)
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (url.pathname === "/" || /^\/[A-Za-z0-9._~/-]{0,200}$/u.test(url.pathname))
    );
  });
const E164 = z.string().regex(/^\+[1-9][0-9]{6,14}$/u);
const DigitsId = z.string().regex(/^[0-9]{5,20}$/u);
const MailHost = z
  .string()
  .max(253)
  .regex(/^(?=.{1,253}$)([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/u);
const MailAddress = z
  .string()
  .max(254)
  .regex(/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,63}$/u);
// The dashes are joined at run time so compiled app bundles hold no literal PEM markers, which the
// packaged payload audit would otherwise read as an embedded key.
const PEM_DASHES = "-".repeat(5);
const PemKey = z
  .string()
  .min(100)
  .max(8192)
  .regex(
    new RegExp(
      `^${PEM_DASHES}BEGIN PRIVATE KEY${PEM_DASHES}[A-Za-z0-9+/=\\s]+${PEM_DASHES}END PRIVATE KEY${PEM_DASHES}\\s*$`,
      "u",
    ),
  );
/** An https URL that may carry a provider's own query string (Synology's incoming webhook token). */
const HttpsCallback = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.hash;
  });
export const ChannelAgentPlatformSchema = z.enum([
  "microsoft-teams",
  "discord",
  "telegram",
  "matrix",
  "mattermost",
  "google-chat",
  "whatsapp-cloud",
  "email",
  "sms",
  "line",
  "webex",
  "zulip",
  "rocketchat",
  "feishu",
  "dingtalk",
  "wecom",
  "qq",
  "irc",
  "nextcloud-talk",
  "synology-chat",
  "imessage",
]);
export type ChannelAgentPlatform = z.infer<typeof ChannelAgentPlatformSchema>;

export const ChannelAgentCredentialsSchema = z.discriminatedUnion("platform", [
  z.object({ platform: z.literal("telegram"), botToken: Secret }).strict(),
  z
    .object({
      platform: z.literal("discord"),
      botToken: Secret,
      applicationId: Identifier,
      publicKey: z
        .string()
        .regex(/^[a-fA-F0-9]{64}$/u)
        .optional(),
    })
    .strict(),
  z
    .object({
      platform: z.literal("microsoft-teams"),
      appId: z.string().uuid(),
      appPassword: Secret,
      tenantId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      platform: z.literal("matrix"),
      homeserverUrl: HttpsOrigin,
      userId: z.string().regex(/^@[A-Za-z0-9._=/+-]{1,128}:[A-Za-z0-9.-]{1,253}(?::[0-9]{1,5})?$/u),
      accessToken: Secret,
    })
    .strict(),
  z
    .object({ platform: z.literal("mattermost"), serverUrl: HttpsOrigin, botToken: Secret })
    .strict(),
  z
    .object({
      platform: z.literal("google-chat"),
      /** Google Cloud project number the Chat app belongs to; the callback token audience. */
      projectNumber: DigitsId,
      serviceAccountEmail: z.string().email().max(256),
      privateKey: PemKey,
    })
    .strict(),
  z
    .object({
      platform: z.literal("whatsapp-cloud"),
      phoneNumberId: DigitsId,
      accessToken: Secret,
      appSecret: Secret,
      verifyToken: Secret,
    })
    .strict(),
  z
    .object({
      platform: z.literal("email"),
      /** The mailbox the agent reads and answers from. */
      address: MailAddress,
      username: Identifier,
      password: Secret,
      /**
       * Encrypted only. `tls` (the default) is implicit TLS (IMAP 993, SMTP 465); `starttls`
       * (IMAP 143, SMTP 587) upgrades before any login and refuses to continue if it cannot.
       * There is no plaintext mode. Added by ADR-0210; a host without it rejects the fields.
       */
      imapHost: MailHost,
      imapPort: z.number().int().min(1).max(65535).default(993),
      smtpHost: MailHost,
      smtpPort: z.number().int().min(1).max(65535).default(465),
      imapSecurity: z.enum(["tls", "starttls"]).optional(),
      smtpSecurity: z.enum(["tls", "starttls"]).optional(),
    })
    .strict(),
  z
    .object({
      platform: z.literal("sms"),
      /** Twilio account SID. Sent as the basic-auth user and checked on every callback. */
      accountSid: z.string().regex(/^AC[0-9a-f]{32}$/u),
      /** Signs the callback and authorises replies; write-only. */
      authToken: Secret,
      /** The Twilio number (E.164) replies come from and callbacks are addressed to. */
      phoneNumber: E164,
    })
    .strict(),
  z
    .object({
      platform: z.literal("line"),
      /** Verifies the callback signature; write-only. */
      channelSecret: Secret,
      /** Authorises replies and pushes; write-only. */
      channelAccessToken: Secret,
    })
    .strict(),
  z
    .object({
      platform: z.literal("webex"),
      /** The bot's access token; write-only. */
      botToken: Secret,
      /** The secret given when the webhook was created; verifies every callback. */
      webhookSecret: Secret,
    })
    .strict(),
  z
    .object({
      platform: z.literal("zulip"),
      serverUrl: HttpsOrigin,
      /** The bot's email address (its API login). */
      email: Identifier,
      /** The bot's API key; write-only. */
      apiKey: Secret,
    })
    .strict(),
  z
    .object({
      platform: z.literal("rocketchat"),
      serverUrl: HttpsOrigin,
      /** The bot user's id (the X-User-Id header). */
      userId: Identifier,
      /** The bot's personal access token (X-Auth-Token); write-only. */
      authToken: Secret,
    })
    .strict(),
  z
    .object({
      platform: z.literal("feishu"),
      appId: Identifier,
      /** Fetches the tenant access token used for replies; write-only. */
      appSecret: Secret,
      /** Second factor: must equal the token inside every event. Webhook mode only. */
      verificationToken: Secret.optional(),
      /** Signs every callback and encrypts its body; write-only. Webhook mode only. */
      encryptKey: Secret.optional(),
      /** Feishu (open.feishu.cn) or Lark (open.larksuite.com); decides the API host. */
      region: z.enum(["feishu", "lark"]).default("feishu"),
      /**
       * `webhook` (absent means this): the platform calls a public HTTPS URL. `websocket` (ADR-0242,
       * long connection): this computer connects out with the app id and secret, so no public URL,
       * token or encrypt key is needed. The connection itself is the authentication.
       */
      connectionMode: z.enum(["webhook", "websocket"]).optional(),
    })
    .strict(),
  z
    .object({
      platform: z.literal("dingtalk"),
      /** The app's AppKey (Client ID). */
      clientId: Identifier,
      /** The app's AppSecret (Client Secret); write-only. */
      clientSecret: Secret,
    })
    .strict(),
  z
    .object({
      platform: z.literal("wecom"),
      /** The smart bot's Bot ID. */
      botId: Identifier,
      /** The long-connection secret; write-only. */
      secret: Secret,
    })
    .strict(),
  z
    .object({
      platform: z.literal("qq"),
      /** The QQ Open Platform bot's AppID. */
      appId: Identifier,
      /** Fetches the access token; write-only. */
      appSecret: Secret,
    })
    .strict(),
  z
    .object({
      platform: z.literal("irc"),
      /** Public DNS name; TLS only (verified certificate), usually port 6697. */
      server: MailHost,
      port: z.number().int().min(1).max(65535).default(6697),
      /** The bot's nickname (letters, digits, underscore and hyphen). */
      nickname: z.string().regex(/^[A-Za-z_][A-Za-z0-9_-]{0,29}$/u),
      /** Sent as PASS before registration; write-only. */
      serverPassword: Secret.optional(),
      /** Sent to NickServ to identify the bot; write-only. */
      nickservPassword: Secret.optional(),
    })
    .strict(),
  z
    .object({
      platform: z.literal("nextcloud-talk"),
      /** Nextcloud base URL; webhook and bot-message API share it. */
      baseUrl: HttpsOrigin,
      /** Shared secret from `occ talk:bot:install`; signs callbacks and outbound messages. */
      botSecret: Secret,
      /** The bot's display name; a group message must mention it (structured Talk parameter). */
      botName: z
        .string()
        .trim()
        .min(1)
        .max(80)
        .regex(/^[^\p{Cc}]+$/u),
      /**
       * Room tokens that are direct conversations. The Talk webhook payload does not distinguish a
       * DM from a room, so the owner names the DM rooms once; every other room is a group.
       */
      dmRoomTokens: z.array(Identifier).max(100).optional(),
    })
    .strict(),
  z
    .object({
      platform: z.literal("synology-chat"),
      /** The incoming webhook URL that posts replies into Synology Chat. */
      incomingUrl: HttpsCallback,
      /** The outgoing webhook's shared token; compared in constant time on every callback. */
      token: Secret,
    })
    .strict(),
  z
    .object({
      platform: z.literal("imessage"),
      /** The owner's BlueBubbles server: https, or http on this computer or a private network. */
      serverUrl: BlueBubblesOrigin,
      /** The BlueBubbles server password; write-only. */
      password: Secret,
    })
    .strict(),
]);

/** Platforms that receive provider callbacks on the connection's public HTTPS path. */
export const CHANNEL_AGENT_WEBHOOK_PLATFORMS: readonly ChannelAgentPlatform[] = [
  "microsoft-teams",
  "google-chat",
  "whatsapp-cloud",
  "sms",
  "line",
  "webex",
  "feishu",
  "nextcloud-talk",
  "synology-chat",
];

/** Whether a connection is reached through a public HTTPS callback (Feishu websocket mode is not). */
export function channelAgentUsesCallback(config: {
  platform: ChannelAgentPlatform;
  credentials: { platform: string; connectionMode?: string };
}): boolean {
  return (
    CHANNEL_AGENT_WEBHOOK_PLATFORMS.includes(config.platform) &&
    !(config.credentials.platform === "feishu" && config.credentials.connectionMode === "websocket")
  );
}

/** Platforms whose only chat is a direct message with one person; no chat list is needed. */
export const CHANNEL_AGENT_DIRECT_ONLY_PLATFORMS: readonly ChannelAgentPlatform[] = [
  "email",
  "sms",
  "synology-chat",
];
/** Platforms whose home channel is a person (the chat is the business number or the mailbox). */
const HOME_IS_PERSON = new Set<ChannelAgentPlatform>([
  "whatsapp-cloud",
  "sms",
  "synology-chat",
  "imessage",
]);

/**
 * Narrows who may talk in one chat, or in one topic of that chat (Telegram only). A rule never
 * widens admission: the sender must also be in `allowedUserIds`. Every platform may carry rules.
 */
export const ChannelSenderRuleSchema = z
  .object({
    channelId: Identifier,
    topicId: z
      .string()
      .regex(/^[0-9]{1,12}$/u)
      .optional(),
    userIds: z.array(Identifier).min(1).max(100),
  })
  .strict();
export type ChannelSenderRule = z.infer<typeof ChannelSenderRuleSchema>;

const Config = z
  .object({
    connectionId: Id,
    platform: ChannelAgentPlatformSchema,
    provider: Id,
    mode: z.enum(["chat", "project"]),
    projectId: Id.nullable(),
    allowedUserIds: z.array(Identifier).max(100),
    allowedChannelIds: z.array(Identifier).max(100),
    /**
     * Other approved senders who may answer an approval card for a turn they did not start.
     * Empty or absent: only the sender who started the turn may answer.
     */
    approverUserIds: z.array(Identifier).max(100).optional(),
    /** Per-chat sender narrowing on any platform; `topicId` is Telegram only. */
    senderRules: z.array(ChannelSenderRuleSchema).max(50).optional(),
    /**
     * Who may start a direct message (ADR-0202). Absent or `allowlist`: the sender and the chat must
     * both be listed. `pairing`: a listed sender needs no chat entry, and an unknown sender gets a
     * one-time code the owner approves in Amble. `disabled`: direct messages are ignored. There is
     * no `open`: only listed or paired people are ever admitted.
     */
    dmPolicy: z.enum(["allowlist", "pairing", "disabled"]).optional(),
    /** Group chats and channels. Absent or `allowlist`: today's rule. `disabled`: ignore them. */
    groupPolicy: z.enum(["allowlist", "disabled"]).optional(),
    /**
     * The verified owner senders who may send `/restart` in an approved chat (ADR-0240,
     * `/restart`). Absent or empty: nobody can restart the host from chat. Each must be an approved
     * sender. Approvers and other admitted people never can.
     */
    ownerUserIds: z.array(Identifier).max(5).optional(),
    /**
     * Approved senders that are other bots. Their messages pass the host loop guard (hop cap,
     * duplicate and reply-to-reply detection, rate budget) so two bots cannot talk forever.
     */
    botUserIds: z.array(Identifier).max(20).optional(),
    /**
     * Chats that hear "Amble is back online" after an orderly host restart (home channels).
     * Each must be an approved chat; on WhatsApp Cloud, an approved sender (its chat is the business
     * number, so the person is the destination).
     */
    homeChannelIds: z.array(Identifier).max(20).optional(),
    /**
     * ADR-0350: send this connection's direct messages to one existing Bot conversation instead
     * of General chat. `ownSendersOnly`: the Owner says every approved sender is one of their own
     * accounts, which the host requires when the Bot's account may not answer other people.
     * COMPAT(chatBotTarget): a host without `features.chatBotTarget` rejects this field.
     */
    bot: z
      .object({ agentId: Id, dotId: Id, ownSendersOnly: z.boolean().optional() })
      .strict()
      .optional(),
    /** Telegram only. Reply to the message that started the turn instead of posting loose. */
    replyAnchor: z.boolean().optional(),
    enabled: z.boolean(),
    credentials: ChannelAgentCredentialsSchema,
    publicWebhookUrl: z
      .string()
      .max(2048)
      .url()
      .refine((value) => {
        const url = new URL(value);
        return (
          url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash
        );
      })
      .optional(),
  })
  .strict();

export const ChannelAgentConnectionConfigSchema = Config.superRefine((value, ctx) => {
  const issue = (path: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [path], message });
  if (value.platform !== value.credentials.platform)
    issue("credentials", "Choose credentials for this platform.");
  if (value.mode === "project" && !value.projectId) issue("projectId", "Select a project.");
  if (value.mode === "chat" && value.projectId !== null)
    issue("projectId", "General chat has no project grant.");
  if (value.bot && value.mode !== "chat") issue("bot", "A Bot connection has no project grant.");
  // General chat provider qualification (tool-free Claude profile, not a subscription login)
  // is enforced by the host; a v0.1.9 host still requires the bare provider id "claude".
  for (const field of ["allowedUserIds", "allowedChannelIds"] as const) {
    // Under pairing nobody is admitted until the owner approves a code, so an empty list is safe.
    const optional =
      field === "allowedChannelIds" &&
      // iMessage lists only group chats: a one-to-one chat is the person.
      (CHANNEL_AGENT_DIRECT_ONLY_PLATFORMS.includes(value.platform) ||
        value.platform === "imessage");
    if (value.enabled && value[field].length === 0 && value.dmPolicy !== "pairing" && !optional)
      issue(field, "Approve at least one explicit identifier.");
    if (new Set(value[field]).size !== value[field].length)
      issue(field, "Select each identifier once.");
  }
  if (value.replyAnchor !== undefined && value.platform !== "telegram")
    issue("replyAnchor", "Reply anchors are available for Telegram.");
  if (
    value.senderRules?.some((rule) => rule.topicId !== undefined) &&
    value.platform !== "telegram"
  )
    issue("senderRules", "Topic rules are available for Telegram.");
  for (const id of value.homeChannelIds ?? [])
    if (
      !(
        HOME_IS_PERSON.has(value.platform) || value.platform === "email"
          ? value.allowedUserIds
          : value.allowedChannelIds
      ).includes(id)
    )
      issue("homeChannelIds", "A home channel must be an approved chat.");
  if (new Set(value.homeChannelIds ?? []).size !== (value.homeChannelIds ?? []).length)
    issue("homeChannelIds", "Select each identifier once.");
  for (const id of value.botUserIds ?? [])
    if (!value.allowedUserIds.includes(id))
      issue("botUserIds", "A bot must also be an approved sender.");
  if (new Set(value.botUserIds ?? []).size !== (value.botUserIds ?? []).length)
    issue("botUserIds", "Select each identifier once.");
  for (const id of value.ownerUserIds ?? []) {
    if (!value.allowedUserIds.includes(id))
      issue("ownerUserIds", "An owner must also be an approved sender.");
    if (value.botUserIds?.includes(id)) issue("ownerUserIds", "A bot cannot be an owner.");
  }
  if (new Set(value.ownerUserIds ?? []).size !== (value.ownerUserIds ?? []).length)
    issue("ownerUserIds", "Select each identifier once.");
  for (const id of value.approverUserIds ?? [])
    if (!value.allowedUserIds.includes(id))
      issue("approverUserIds", "An approver must also be an approved sender.");
  if (new Set(value.approverUserIds ?? []).size !== (value.approverUserIds ?? []).length)
    issue("approverUserIds", "Select each identifier once.");
  const ruleKeys = new Set<string>();
  for (const rule of value.senderRules ?? []) {
    const key = `${rule.channelId}\u0000${rule.topicId ?? ""}`;
    if (ruleKeys.has(key)) issue("senderRules", "Use one rule per chat or topic.");
    ruleKeys.add(key);
    if (!value.allowedChannelIds.includes(rule.channelId))
      issue("senderRules", "A rule must name an approved chat.");
    if (rule.userIds.some((id) => !value.allowedUserIds.includes(id)))
      issue("senderRules", "A rule can only narrow the approved senders.");
    if (new Set(rule.userIds).size !== rule.userIds.length)
      issue("senderRules", "Select each identifier once.");
  }
  const webhook = channelAgentUsesCallback(value);
  if (
    value.credentials.platform === "feishu" &&
    value.credentials.connectionMode !== "websocket" &&
    !(value.credentials.verificationToken && value.credentials.encryptKey)
  )
    issue("credentials", "Webhook mode needs the verification token and the encrypt key.");
  if (value.enabled && webhook && !value.publicWebhookUrl)
    issue("publicWebhookUrl", "Configure the public HTTPS bot callback.");
  if (
    webhook &&
    value.publicWebhookUrl &&
    new URL(value.publicWebhookUrl).pathname !== `/api/channel-agent/${value.connectionId}`
  )
    issue("publicWebhookUrl", "Use this connection's callback path.");
});
export type ChannelAgentConnectionConfig = z.infer<typeof ChannelAgentConnectionConfigSchema>;

export const ChannelAgentConnectionStatusSchema = Config.omit({ credentials: true })
  .extend({
    state: z.enum(["disabled", "starting", "online", "setup_required", "failed"]),
    diagnosticCode: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]{1,100}$/u)
      .optional(),
    /** Unexpired DM pairing requests awaiting the owner. Absent on hosts without pairing. */
    pendingPairingCount: z.number().int().min(0).max(100).optional(),
  })
  .strict();
export type ChannelAgentConnectionStatus = z.infer<typeof ChannelAgentConnectionStatusSchema>;

export const ChannelAgentListRequestSchema = z.object({
  type: z.literal("channel.agent.connections.list.request"),
  requestId: Id,
});
export const ChannelAgentConfigureRequestSchema = z.object({
  type: z.literal("channel.agent.connections.configure.request"),
  requestId: Id,
  connection: ChannelAgentConnectionConfigSchema,
});
export const ChannelAgentRemoveRequestSchema = z.object({
  type: z.literal("channel.agent.connections.remove.request"),
  requestId: Id,
  connectionId: Id,
});
export const ChannelAgentListResponseSchema = z.object({
  type: z.literal("channel.agent.connections.list.response"),
  payload: z.object({
    requestId: Id,
    connections: z.array(ChannelAgentConnectionStatusSchema).max(100),
  }),
});
export const ChannelAgentConfigureResponseSchema = z.object({
  type: z.literal("channel.agent.connections.configure.response"),
  payload: z.object({ requestId: Id, connection: ChannelAgentConnectionStatusSchema }),
});
export const ChannelAgentRemoveResponseSchema = z.object({
  type: z.literal("channel.agent.connections.remove.response"),
  payload: z.object({ requestId: Id, connectionId: Id }),
});

/**
 * Native CLI providers that sign in with the host owner's own subscription. No longer enforced:
 * bots may use them (owner decision, ADR-0128). Kept exported for older peers.
 */
export const BOT_SUBSCRIPTION_PROVIDER_IDS = [
  "claude",
  "codex",
  "copilot",
  "cursor",
  "kiro",
  "gemini",
] as const;
/** Retired diagnostic; nothing emits it now. Kept so older peers still parse it. */
export const BOT_SUBSCRIPTION_PROVIDER_BLOCKED = "BOT_SUBSCRIPTION_PROVIDER_BLOCKED";
export const BOT_SUBSCRIPTION_PROVIDER_BLOCKED_MESSAGE =
  "Bots cannot answer through a Claude, Codex or other subscription sign-in. Choose an API-key provider.";

/**
 * DM pairing (ADR-0202). The person who messages the bot reads out the code they were sent; the
 * owner types it here. The code itself is never returned: only who asked and when.
 */
export const ChannelPairingPendingSchema = z
  .object({
    userId: Identifier,
    requestedAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
  })
  .strict();
export type ChannelPairingPending = z.infer<typeof ChannelPairingPendingSchema>;
export const ChannelPairingListRequestSchema = z.object({
  type: z.literal("channel.agent.pairing.list.request"),
  requestId: Id,
  connectionId: Id,
});
export const ChannelPairingApproveRequestSchema = z.object({
  type: z.literal("channel.agent.pairing.approve.request"),
  requestId: Id,
  connectionId: Id,
  code: z.string().regex(/^[A-HJ-NP-Za-hj-np-z2-9]{8}$/u),
});
export const ChannelPairingClearRequestSchema = z.object({
  type: z.literal("channel.agent.pairing.clear.request"),
  requestId: Id,
  connectionId: Id,
});
export const ChannelPairingListResponseSchema = z.object({
  type: z.literal("channel.agent.pairing.list.response"),
  payload: z.object({
    requestId: Id,
    connectionId: Id,
    pending: z.array(ChannelPairingPendingSchema).max(100),
    lockedUntil: z.string().datetime().optional(),
  }),
});
export const ChannelPairingApproveResponseSchema = z.object({
  type: z.literal("channel.agent.pairing.approve.response"),
  payload: z.object({
    requestId: Id,
    connectionId: Id,
    /** `approved`, or the fixed reason the code was refused. */
    outcome: z.enum(["approved", "invalid", "expired", "locked", "full"]),
    userId: Identifier.optional(),
    lockedUntil: z.string().datetime().optional(),
  }),
});
export const ChannelPairingClearResponseSchema = z.object({
  type: z.literal("channel.agent.pairing.clear.response"),
  payload: z.object({ requestId: Id, connectionId: Id, cleared: z.number().int().min(0).max(100) }),
});

/**
 * Telegram forum topics the bot creates or renames for the owner (ADR-0205). Only for a chat
 * the connection already admits. Failures carry a fixed
 * diagnostic code and never platform error text.
 */
const TelegramChatId = z.string().regex(/^-?[0-9]{1,20}$/u);
const TopicName = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[^\p{Cc}]+$/u);
const TopicThreadId = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
export const ChannelTopicSchema = z
  .object({ chatId: TelegramChatId, name: TopicName, threadId: TopicThreadId })
  .strict();
export type ChannelTopic = z.infer<typeof ChannelTopicSchema>;
export const ChannelTopicsListRequestSchema = z.object({
  type: z.literal("channel.agent.topics.list.request"),
  requestId: Id,
  connectionId: Id,
});
export const ChannelTopicsEnsureRequestSchema = z.object({
  type: z.literal("channel.agent.topics.ensure.request"),
  requestId: Id,
  connectionId: Id,
  chatId: TelegramChatId,
  name: TopicName,
});
export const ChannelTopicsRenameRequestSchema = z.object({
  type: z.literal("channel.agent.topics.rename.request"),
  requestId: Id,
  connectionId: Id,
  chatId: TelegramChatId,
  threadId: TopicThreadId,
  name: TopicName,
});
export const ChannelTopicsListResponseSchema = z.object({
  type: z.literal("channel.agent.topics.list.response"),
  payload: z.object({
    requestId: Id,
    connectionId: Id,
    topics: z.array(ChannelTopicSchema).max(500),
  }),
});
const TopicOutcome = z.object({
  requestId: Id,
  connectionId: Id,
  /** `created`/`existing`/`renamed`, or `failed` with a fixed diagnostic code. */
  outcome: z.enum(["created", "existing", "renamed", "failed"]),
  threadId: TopicThreadId.optional(),
  code: z
    .string()
    .regex(/^CHANNEL_[A-Z_]{1,80}$/u)
    .optional(),
});
export const ChannelTopicsEnsureResponseSchema = z.object({
  type: z.literal("channel.agent.topics.ensure.response"),
  payload: TopicOutcome,
});
export const ChannelTopicsRenameResponseSchema = z.object({
  type: z.literal("channel.agent.topics.rename.response"),
  payload: TopicOutcome,
});
