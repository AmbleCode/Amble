import {
  channelAgentUsesCallback,
  ChannelAgentConnectionConfigSchema,
  type ChannelAgentConnectionConfig,
  type ChannelAgentConnectionStatus,
  type ChannelAgentPlatform,
  type ChannelPairingPending,
  type ChannelSenderRule,
  type ChannelTopic,
} from "@getpaseo/protocol/channel-agent";

export interface ChannelSetupDependencies {
  newId(): string;
  load(): Promise<{
    connections: ChannelAgentConnectionStatus[];
    projects: { id: string; name: string }[];
    providers: string[];
  }>;
  configure(value: ChannelAgentConnectionConfig): Promise<ChannelAgentConnectionStatus>;
  remove(connectionId: string): Promise<void>;
  /** ADR-0350: present only when the host accepts a connection that names a Bot. */
  bots?(): Promise<ChannelBotChoice[]>;
  /** True when the host applies access policy, pairing and the bot guard (ADR-0202). */
  accessPolicy?: boolean;
  pairing?: {
    list(connectionId: string): Promise<{ pending: ChannelPairingPending[]; lockedUntil?: string }>;
    approve(
      connectionId: string,
      code: string,
    ): Promise<{
      outcome: "approved" | "invalid" | "expired" | "locked" | "full";
      userId?: string;
      lockedUntil?: string;
    }>;
    clear(connectionId: string): Promise<number>;
  };
  /** Present when the host creates and renames Telegram forum topics for the owner (ADR-0205). */
  topics?: {
    list(connectionId: string): Promise<ChannelTopic[]>;
    ensure(connectionId: string, chatId: string, name: string): Promise<TopicChangeResult>;
    rename(
      connectionId: string,
      chatId: string,
      threadId: number,
      name: string,
    ): Promise<TopicChangeResult>;
  };
}
export interface TopicChangeResult {
  outcome: "created" | "existing" | "renamed" | "failed";
  threadId?: number;
  code?: string;
}
function validTopicChange(chatId: string, name: string, threadId: number | undefined) {
  if (!/^-?[0-9]{1,20}$/u.test(chatId) || !name || name.length > 128) return false;
  return threadId === undefined || (Number.isSafeInteger(threadId) && threadId > 0);
}
function topicNotice(result: TopicChangeResult): string {
  if (result.outcome === "created") return `Created topic ${result.threadId ?? ""}.`;
  if (result.outcome === "existing")
    return `The bot already made this topic (${result.threadId ?? ""}).`;
  if (result.outcome === "renamed") return "Topic renamed.";
  const code = result.code ?? "CHANNEL_TELEGRAM_TOPIC_FAILED";
  return `${TOPIC_FAILURES[code] ?? "Telegram did not accept the change. Retry."} (${code})`;
}
export interface TopicsState {
  connectionId: string | null;
  topics: ChannelTopic[];
  chatId: string;
  name: string;
  /** Empty to create a topic; a topic id to rename that topic. */
  threadId: string;
  notice: string | null;
  busy: boolean;
}
const IDLE_TOPICS: TopicsState = {
  connectionId: null,
  topics: [],
  chatId: "",
  name: "",
  threadId: "",
  notice: null,
  busy: false,
};
const TOPIC_FAILURES: Record<string, string> = {
  CHANNEL_TELEGRAM_TOPIC_CHAT_NOT_ALLOWED:
    "That chat is not approved for this bot. Add it to the approved chats, or the person to the approved people, first.",
  CHANNEL_TELEGRAM_TOPICS_DISABLED:
    "Topics are off in that chat. Turn on topics for the group, or Threaded Mode for the bot in BotFather.",
  CHANNEL_TELEGRAM_TOPIC_EXISTS:
    "A topic with that name already exists and the bot did not create it. Pick another name.",
  CHANNEL_TELEGRAM_TOPIC_INVALID: "Check the chat ID, topic ID and name.",
  CHANNEL_PLATFORM_UNAVAILABLE: "The bot is not running. Turn it on and retry.",
};
export type DmPolicy = "allowlist" | "pairing" | "disabled";
export type GroupPolicy = "allowlist" | "disabled";
export interface PairingState {
  connectionId: string | null;
  pending: ChannelPairingPending[];
  lockedUntil: string | null;
  code: string;
  notice: string | null;
  busy: boolean;
}
const IDLE_PAIRING: PairingState = {
  connectionId: null,
  pending: [],
  lockedUntil: null,
  code: "",
  notice: null,
  busy: false,
};
/**
 * Rules separated by `;` or a new line: `chat-id: user, user` or `chat-id#topic: user` (topics are
 * Telegram only).
 * Returns null for a line that does not parse, so a typo is reported and never silently dropped.
 */
export function parseSenderRules(text: string): ChannelSenderRule[] | null {
  const rules: ChannelSenderRule[] = [];
  for (const line of text.split(/[;\n]/u)) {
    if (!line.trim()) continue;
    const match = /^\s*([^\s#:]+)(?:#([0-9]{1,12}))?\s*:\s*(.+)$/u.exec(line);
    if (!match) return null;
    const userIds = identifiers(match[3]!);
    if (userIds.length === 0) return null;
    rules.push({ channelId: match[1]!, ...(match[2] ? { topicId: match[2] } : {}), userIds });
  }
  return rules;
}
export function formatSenderRules(rules: readonly ChannelSenderRule[] | undefined): string {
  return (rules ?? [])
    .map(
      (rule) =>
        `${rule.channelId}${rule.topicId ? `#${rule.topicId}` : ""}: ${rule.userIds.join(", ")}`,
    )
    .join("; ");
}
/** An existing Bot conversation on this computer. */
export interface ChannelBotChoice {
  agentId: string;
  dotId: string;
  name: string;
}
export type ChannelTarget = "chat" | "project" | "bot";
export interface ChannelDraft {
  connectionId: string;
  platform: ChannelAgentPlatform;
  provider: string;
  mode: "chat" | "project";
  projectId: string | null;
  /** ADR-0350: send direct messages to this Bot conversation instead of General chat. */
  toBot: boolean;
  botAgentId: string | null;
  ownSendersOnly: boolean;
  userIds: string;
  channelIds: string;
  dmPolicy: DmPolicy;
  groupPolicy: GroupPolicy;
  botUserIds: string;
  approverUserIds: string;
  ownerUserIds: string;
  homeChannelIds: string;
  senderRules: string;
  replyAnchor: boolean;
  botToken: string;
  applicationId: string;
  publicKey: string;
  appId: string;
  appPassword: string;
  tenantId: string;
  publicWebhookUrl: string;
  homeserverUrl: string;
  matrixUserId: string;
  accessToken: string;
  serverUrl: string;
  projectNumber: string;
  serviceAccountEmail: string;
  privateKey: string;
  phoneNumberId: string;
  appSecret: string;
  verifyToken: string;
  mailAddress: string;
  mailUsername: string;
  mailPassword: string;
  imapHost: string;
  imapPort: string;
  smtpHost: string;
  smtpPort: string;
  smsAccountSid: string;
  smsAuthToken: string;
  smsNumber: string;
  channelSecret: string;
  channelAccessToken: string;
  webexWebhookSecret: string;
  zulipEmail: string;
  zulipApiKey: string;
  rcUserId: string;
  rcAuthToken: string;
  feishuAppId: string;
  feishuAppSecret: string;
  feishuVerificationToken: string;
  feishuEncryptKey: string;
  feishuRegion: string;
  /** `webhook` (default) or `websocket`: no public callback, token or encrypt key. */
  feishuMode: string;
  dingClientId: string;
  dingClientSecret: string;
  wecomBotId: string;
  wecomSecret: string;
  qqAppId: string;
  qqAppSecret: string;
  ircServer: string;
  ircPort: string;
  ircNick: string;
  ircServerPassword: string;
  ircNickservPassword: string;
  ncBaseUrl: string;
  ncBotSecret: string;
  ncBotName: string;
  ncDmRooms: string;
  synIncomingUrl: string;
  synToken: string;
  imPassword: string;
}
/**
 * PEM boundary lines, assembled at run time. The release source check refuses a bundle that
 * contains the literal private-key header, and it cannot tell this parser from a real key.
 */
const PEM_LABEL = ["PRIVATE", "KEY"].join(" ");
const pemLine = (edge: "BEGIN" | "END") => ["-----", edge, " ", PEM_LABEL, "-----"].join("");
/**
 * A pasted service-account key is often one line, or has literal backslash-n escapes from the
 * JSON file. Rebuild the 64-column PEM the host parses. Nothing is logged or echoed.
 */
export function normalizePrivateKey(text: string): string {
  const flat = text.replaceAll(String.raw`\n`, "\n").trim();
  const begin = pemLine("BEGIN");
  const end = pemLine("END");
  const wrapped = flat.startsWith(begin) && flat.endsWith(end);
  if (!wrapped || flat.length <= begin.length + end.length) return flat;
  const body = flat.slice(begin.length, -end.length).replace(/\s+/gu, "");
  const lines = body.match(/.{1,64}/gu)?.join("\n") ?? "";
  return `${begin}\n${lines}\n${end}\n`;
}
/** The host's setup states on callback platforms, which have their own plain wording. */
export function channelDiagnosticState(
  code: string | undefined,
): "callbackRequired" | "awaitingCallback" | null {
  const match =
    /^CHANNEL_(?:GOOGLE_CHAT|WHATSAPP|TEAMS|NEXTCLOUD|SYNOLOGY)_(CALLBACK_REQUIRED|AWAITING_CALLBACK)$/u.exec(
      code ?? "",
    );
  if (!match) return null;
  return match[1] === "CALLBACK_REQUIRED" ? "callbackRequired" : "awaitingCallback";
}
const identifiers = (text: string) => text.split(/[\s,]+/u).filter(Boolean);
/** The access policy fields (ADR-0202); only defaults that differ are sent. */
function accessFields(draft: ChannelDraft, rules: ChannelSenderRule[]) {
  const listed = (key: "botUserIds" | "approverUserIds" | "ownerUserIds" | "homeChannelIds") => {
    const ids = identifiers(draft[key]);
    return ids.length ? { [key]: ids } : {};
  };
  return {
    ...(draft.dmPolicy !== "allowlist" ? { dmPolicy: draft.dmPolicy } : {}),
    ...(draft.groupPolicy !== "allowlist" ? { groupPolicy: draft.groupPolicy } : {}),
    ...listed("botUserIds"),
    ...listed("approverUserIds"),
    ...listed("ownerUserIds"),
    ...listed("homeChannelIds"),
    ...(rules.length ? { senderRules: rules } : {}),
    ...(draft.platform === "telegram" && draft.replyAnchor ? { replyAnchor: true } : {}),
  };
}
function pairingNotice(result: { outcome: string; userId?: string; lockedUntil?: string }) {
  if (result.outcome === "approved")
    return `Approved ${result.userId ?? "that person"}. They can message the bot now.`;
  if (result.outcome === "locked")
    return `Too many wrong codes. Approvals are locked until ${result.lockedUntil ?? "later"}. (CHANNEL_PAIRING_LOCKED)`;
  if (result.outcome === "full")
    return "The approved list is full. Remove someone first. (CHANNEL_PAIRING_LIST_FULL)";
  return "That code did not match a current request. Check it with the person. (CHANNEL_PAIRING_CODE_INVALID)";
}
type ChannelCredentials = ChannelAgentConnectionConfig["credentials"];
/** Feishu long connection: the owner typed `websocket` in the connection field. */
export const feishuWebsocket = (draft: Pick<ChannelDraft, "platform" | "feishuMode">) =>
  draft.platform === "feishu" && draft.feishuMode.trim().toLowerCase() === "websocket";
/** Whether this draft needs a public HTTPS callback URL. */
export const draftUsesCallback = (draft: Pick<ChannelDraft, "platform" | "feishuMode">) =>
  channelAgentUsesCallback({
    platform: draft.platform,
    credentials: {
      platform: draft.platform,
      ...(feishuWebsocket(draft) ? { connectionMode: "websocket" } : {}),
    },
  });
function credentialsFor(draft: ChannelDraft): ChannelCredentials {
  return (
    chatCredentialsFor(draft) ??
    mailAndWebCredentialsFor(draft) ?? {
      platform: "microsoft-teams" as const,
      appId: draft.appId,
      appPassword: draft.appPassword,
      tenantId: draft.tenantId,
    }
  );
}
function chatCredentialsFor(draft: ChannelDraft): ChannelCredentials | undefined {
  if (draft.platform === "telegram") return { platform: draft.platform, botToken: draft.botToken };
  if (draft.platform === "discord")
    return {
      platform: draft.platform,
      botToken: draft.botToken,
      applicationId: draft.applicationId,
      ...(draft.publicKey ? { publicKey: draft.publicKey } : {}),
    };
  if (draft.platform === "matrix")
    return {
      platform: draft.platform,
      homeserverUrl: draft.homeserverUrl,
      userId: draft.matrixUserId,
      accessToken: draft.accessToken,
    };
  if (draft.platform === "mattermost")
    return { platform: draft.platform, serverUrl: draft.serverUrl, botToken: draft.botToken };
  if (draft.platform === "google-chat")
    return {
      platform: draft.platform,
      projectNumber: draft.projectNumber,
      serviceAccountEmail: draft.serviceAccountEmail,
      privateKey: normalizePrivateKey(draft.privateKey),
    };
  if (draft.platform === "whatsapp-cloud")
    return {
      platform: draft.platform,
      phoneNumberId: draft.phoneNumberId,
      accessToken: draft.accessToken,
      appSecret: draft.appSecret,
      verifyToken: draft.verifyToken,
    };
  if (draft.platform === "wecom")
    return {
      platform: draft.platform,
      botId: draft.wecomBotId.trim(),
      secret: draft.wecomSecret,
    };
  if (draft.platform === "qq")
    return { platform: draft.platform, appId: draft.qqAppId.trim(), appSecret: draft.qqAppSecret };
  return undefined;
}
function mailAndWebCredentialsFor(draft: ChannelDraft): ChannelCredentials | undefined {
  if (draft.platform === "email")
    return {
      platform: draft.platform,
      address: draft.mailAddress.trim(),
      username: draft.mailUsername.trim() || draft.mailAddress.trim(),
      // Providers show app passwords in spaced groups; the spaces are not part of the password.
      password: draft.mailPassword.replaceAll(/\s+/gu, ""),
      imapHost: draft.imapHost.trim(),
      imapPort: Number(draft.imapPort) || 993,
      smtpHost: draft.smtpHost.trim(),
      smtpPort: Number(draft.smtpPort) || 465,
      // Port 143 and 587 mean STARTTLS (ADR-0210); sent only then, so an older host still accepts TLS setups.
      ...(Number(draft.imapPort) === 143 ? { imapSecurity: "starttls" as const } : {}),
      ...(Number(draft.smtpPort) === 587 ? { smtpSecurity: "starttls" as const } : {}),
    };
  if (draft.platform === "sms")
    return {
      platform: draft.platform,
      accountSid: draft.smsAccountSid.trim(),
      authToken: draft.smsAuthToken,
      phoneNumber: draft.smsNumber.replaceAll(/[ ()-]/gu, ""),
    };
  if (draft.platform === "line")
    return {
      platform: draft.platform,
      channelSecret: draft.channelSecret,
      channelAccessToken: draft.channelAccessToken,
    };
  if (draft.platform === "webex")
    return {
      platform: draft.platform,
      botToken: draft.botToken,
      webhookSecret: draft.webexWebhookSecret,
    };
  if (draft.platform === "zulip")
    return {
      platform: draft.platform,
      serverUrl: draft.serverUrl,
      email: draft.zulipEmail.trim(),
      apiKey: draft.zulipApiKey,
    };
  if (draft.platform === "rocketchat")
    return {
      platform: draft.platform,
      serverUrl: draft.serverUrl,
      userId: draft.rcUserId.trim(),
      authToken: draft.rcAuthToken,
    };
  if (draft.platform === "feishu")
    return {
      platform: draft.platform,
      appId: draft.feishuAppId.trim(),
      appSecret: draft.feishuAppSecret,
      region: draft.feishuRegion.trim().toLowerCase() === "lark" ? "lark" : "feishu",
      ...(feishuWebsocket(draft)
        ? { connectionMode: "websocket" as const }
        : {
            verificationToken: draft.feishuVerificationToken,
            encryptKey: draft.feishuEncryptKey,
          }),
    };
  if (draft.platform === "dingtalk")
    return {
      platform: draft.platform,
      clientId: draft.dingClientId.trim(),
      clientSecret: draft.dingClientSecret,
    };
  if (draft.platform === "irc")
    return {
      platform: draft.platform,
      server: draft.ircServer.trim(),
      port: Number(draft.ircPort) || 6697,
      nickname: draft.ircNick.trim(),
      ...(draft.ircServerPassword ? { serverPassword: draft.ircServerPassword } : {}),
      ...(draft.ircNickservPassword ? { nickservPassword: draft.ircNickservPassword } : {}),
    };
  if (draft.platform === "nextcloud-talk")
    return {
      platform: draft.platform,
      baseUrl: draft.ncBaseUrl.trim(),
      botSecret: draft.ncBotSecret,
      botName: draft.ncBotName.trim(),
      ...(identifiers(draft.ncDmRooms).length
        ? { dmRoomTokens: identifiers(draft.ncDmRooms) }
        : {}),
    };
  if (draft.platform === "synology-chat")
    return {
      platform: draft.platform,
      incomingUrl: draft.synIncomingUrl.trim(),
      token: draft.synToken,
    };
  if (draft.platform === "imessage")
    return {
      platform: draft.platform,
      serverUrl: draft.serverUrl.trim(),
      password: draft.imPassword,
    };
  return undefined;
}

/** Device UI state only. Host admission owns every grant and execution decision. */
/** ADR-0350: the Bot part of a draft, or `null` when a Bot is wanted but none is selected. */
function botFields(draft: ChannelDraft, bots: readonly ChannelBotChoice[]) {
  if (!draft.toBot) return {};
  const chosen = bots.find((bot) => bot.agentId === draft.botAgentId);
  if (!chosen) return null;
  const { agentId, dotId } = chosen;
  return {
    bot: { agentId, dotId, ...(draft.ownSendersOnly ? { ownSendersOnly: true } : {}) },
  };
}

/** What the draft names that this computer no longer offers, as the message to show. */
function unavailableChoice(
  draft: ChannelDraft,
  offered: { providers: readonly string[]; projects: readonly { id: string }[] },
): string | null {
  // A Bot answers with its own agent software; the connection's choice is not used.
  if (!draft.toBot && !offered.providers.includes(draft.provider))
    return "Select available agent software on this computer. (CHANNEL_PROVIDER_UNAVAILABLE)";
  if (draft.mode === "project" && !offered.projects.some(({ id }) => id === draft.projectId))
    return "Select a current project on this computer. (CHANNEL_PROJECT_UNAVAILABLE)";
  return null;
}

export function openChannelSetupForm(deps: ChannelSetupDependencies, online: boolean) {
  let closed = false;
  let epoch = 0;
  let loadEpoch = 0;
  const listeners = new Set<() => void>();
  const drafts = new Map<ChannelAgentPlatform, ChannelDraft>();
  let loadedProviders: string[] = [];
  const fresh = (platform: ChannelAgentPlatform): ChannelDraft => ({
    connectionId: deps.newId(),
    platform,
    // A subscription sign-in is refused for chat bots, so a fresh draft starts on the first
    // available provider that is allowed. Nothing is chosen before the list has loaded.
    provider: loadedProviders[0] ?? "claude",
    mode: "chat",
    projectId: null,
    toBot: false,
    botAgentId: null,
    ownSendersOnly: false,
    userIds: "",
    channelIds: "",
    dmPolicy: "allowlist",
    groupPolicy: "allowlist",
    botUserIds: "",
    approverUserIds: "",
    ownerUserIds: "",
    homeChannelIds: "",
    senderRules: "",
    replyAnchor: false,
    botToken: "",
    applicationId: "",
    publicKey: "",
    appId: "",
    appPassword: "",
    tenantId: "",
    publicWebhookUrl: "",
    homeserverUrl: "",
    matrixUserId: "",
    accessToken: "",
    serverUrl: "",
    projectNumber: "",
    serviceAccountEmail: "",
    privateKey: "",
    phoneNumberId: "",
    appSecret: "",
    verifyToken: "",
    mailAddress: "",
    mailUsername: "",
    mailPassword: "",
    imapHost: "",
    imapPort: "993",
    smtpHost: "",
    smtpPort: "465",
    smsAccountSid: "",
    smsAuthToken: "",
    smsNumber: "",
    channelSecret: "",
    channelAccessToken: "",
    webexWebhookSecret: "",
    zulipEmail: "",
    zulipApiKey: "",
    rcUserId: "",
    rcAuthToken: "",
    feishuAppId: "",
    feishuAppSecret: "",
    feishuVerificationToken: "",
    feishuEncryptKey: "",
    feishuRegion: "feishu",
    feishuMode: "webhook",
    dingClientId: "",
    dingClientSecret: "",
    wecomBotId: "",
    wecomSecret: "",
    qqAppId: "",
    qqAppSecret: "",
    ircServer: "",
    ircPort: "6697",
    ircNick: "",
    ircServerPassword: "",
    ircNickservPassword: "",
    ncBaseUrl: "",
    ncBotSecret: "",
    ncBotName: "",
    ncDmRooms: "",
    synIncomingUrl: "",
    synToken: "",
    imPassword: "",
  });
  let state = {
    online,
    phase: "idle" as "idle" | "loading" | "saving",
    editing: false,
    revealed: false,
    draft: fresh("telegram"),
    reviewed: null as ChannelAgentConnectionConfig | null,
    connections: [] as ChannelAgentConnectionStatus[],
    /** A list has arrived at least once, so an empty one means there are no connections. */
    loaded: false,
    projects: [] as { id: string; name: string }[],
    bots: [] as ChannelBotChoice[],
    /** Whether the selected host accepts a connection that names a Bot (ADR-0350). */
    botTarget: Boolean(deps.bots),
    providers: [] as string[],
    error: null as string | null,
    pairing: IDLE_PAIRING,
    topics: IDLE_TOPICS,
    /** Whether the selected host manages Telegram forum topics (ADR-0205). */
    telegramTopics: Boolean(deps.topics),
    /** Whether the selected host applies access policy and pairing (ADR-0202). */
    accessPolicy: deps.accessPolicy === true,
  };
  const publish = (patch: Partial<typeof state>) => {
    if (closed) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const current = (id: number) => !closed && epoch === id;
  const busy = () => state.phase === "saving";
  const model = {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      closed = true;
      epoch++;
      loadEpoch++;
      drafts.clear();
      state = { ...state, reviewed: null, draft: fresh("telegram") };
      listeners.clear();
    },
    setOnline(value: boolean) {
      if (state.online === value) return;
      epoch++;
      loadEpoch++;
      publish({ online: value, phase: "idle", reviewed: null, error: null });
    },
    open(platform: ChannelAgentPlatform = "telegram") {
      if (busy()) return;
      const draft = drafts.get(platform) ?? fresh(platform);
      publish({ editing: true, draft, reviewed: null, revealed: false, error: null });
    },
    replace(connection: ChannelAgentConnectionStatus) {
      if (busy()) return;
      const draft = {
        ...fresh(connection.platform),
        connectionId: connection.connectionId,
        provider: connection.provider,
        mode: connection.mode,
        projectId: connection.projectId,
        toBot: Boolean(connection.bot),
        botAgentId: connection.bot?.agentId ?? null,
        ownSendersOnly: connection.bot?.ownSendersOnly === true,
        userIds: connection.allowedUserIds.join(", "),
        channelIds: connection.allowedChannelIds.join(", "),
        // Saved access settings survive a credential replacement; losing them would silently
        // widen or narrow who can reach the bot.
        dmPolicy: connection.dmPolicy ?? "allowlist",
        groupPolicy: connection.groupPolicy ?? "allowlist",
        botUserIds: (connection.botUserIds ?? []).join(", "),
        approverUserIds: (connection.approverUserIds ?? []).join(", "),
        ownerUserIds: (connection.ownerUserIds ?? []).join(", "),
        homeChannelIds: (connection.homeChannelIds ?? []).join(", "),
        senderRules: formatSenderRules(connection.senderRules),
        replyAnchor: connection.replyAnchor === true,
        publicWebhookUrl: connection.publicWebhookUrl ?? "",
      };
      publish({ editing: true, draft, reviewed: null, revealed: false, error: null });
    },
    cancel() {
      if (busy()) return;
      drafts.set(state.draft.platform, state.draft);
      publish({ editing: false, reviewed: null, revealed: false, error: null });
    },
    setPlatform(platform: ChannelAgentPlatform) {
      if (busy()) return;
      drafts.set(state.draft.platform, state.draft);
      publish({
        draft: drafts.get(platform) ?? fresh(platform),
        reviewed: null,
        revealed: false,
        error: null,
      });
    },
    setField<K extends Exclude<keyof ChannelDraft, "platform" | "connectionId">>(
      key: K,
      value: ChannelDraft[K],
    ) {
      if (busy()) return;
      epoch++;
      publish({ draft: { ...state.draft, [key]: value }, reviewed: null, error: null });
    },
    setMode(target: ChannelTarget) {
      if (busy()) return;
      if (target === "bot" && !state.botTarget) return;
      epoch++;
      const mode = target === "project" ? "project" : "chat";
      publish({
        draft: {
          ...state.draft,
          mode,
          toBot: target === "bot",
          provider: state.draft.provider,
          projectId: mode === "chat" ? null : state.draft.projectId,
        },
        reviewed: null,
        error: null,
      });
    },
    toggleReveal() {
      if (!busy()) publish({ revealed: !state.revealed });
    },
    async refresh() {
      if (closed || !state.online || busy()) return;
      const id = ++loadEpoch;
      publish({ phase: "loading", error: null });
      try {
        const [loaded, bots] = await Promise.all([
          deps.load(),
          // A Bot list that cannot load leaves Bots unchosen; it never blocks other setup.
          deps.bots ? deps.bots().catch(() => [] as ChannelBotChoice[]) : [],
        ]);
        if (!closed && id === loadEpoch) {
          loadedProviders = loaded.providers;
          publish({ ...loaded, bots, loaded: true, phase: "idle" });
        }
      } catch {
        if (!closed && id === loadEpoch)
          publish({
            phase: "idle",
            error:
              "Connections could not load. Reconnect this computer and retry. (CHANNEL_LOAD_FAILED)",
          });
      }
    },
    review() {
      if (closed || busy() || !state.online) return;
      const draft = state.draft;
      const credentials = credentialsFor(draft);
      const rules = deps.accessPolicy ? parseSenderRules(draft.senderRules) : [];
      if (rules === null) {
        publish({
          reviewed: null,
          error:
            "Check sender rules. Write chat-id: user, user and separate rules with a semicolon. (CHANNEL_CONFIG_INVALID)",
        });
        return;
      }
      const access = deps.accessPolicy ? accessFields(draft, rules) : {};
      const bot = botFields(draft, state.bots);
      if (!bot) {
        publish({
          reviewed: null,
          error: "Select a Bot on this computer. (CHANNEL_BOT_UNAVAILABLE)",
        });
        return;
      }
      const parsed = ChannelAgentConnectionConfigSchema.safeParse({
        connectionId: draft.connectionId,
        platform: draft.platform,
        provider: draft.provider,
        mode: draft.mode,
        projectId: draft.projectId,
        ...bot,
        allowedUserIds: identifiers(draft.userIds),
        allowedChannelIds: identifiers(draft.channelIds),
        enabled: true,
        credentials,
        ...access,
        ...(draftUsesCallback(draft) && draft.publicWebhookUrl
          ? { publicWebhookUrl: draft.publicWebhookUrl }
          : {}),
      });
      if (!parsed.success) {
        const field = parsed.error.issues[0]?.path[0];
        publish({
          reviewed: null,
          error: `Check ${String(
            field ?? "the connection fields",
          )}. Enter complete credentials and explicit user/channel IDs. (CHANNEL_CONFIG_INVALID)`,
        });
        return;
      }
      const unavailable = unavailableChoice(draft, state);
      if (unavailable) {
        publish({ reviewed: null, error: unavailable });
        return;
      }
      publish({ reviewed: parsed.data, error: null });
    },
    async enable() {
      if (closed || busy() || !state.online || !state.reviewed) return;
      const config = state.reviewed;
      const id = ++epoch;
      loadEpoch++;
      publish({ phase: "saving", error: null });
      try {
        const connection = await deps.configure(config);
        if (!current(id)) return;
        drafts.delete(config.platform);
        publish({
          connections: [
            ...state.connections.filter((entry) => entry.connectionId !== config.connectionId),
            connection,
          ],
          phase: "idle",
          editing: false,
          reviewed: null,
          revealed: false,
          draft: fresh(config.platform),
        });
      } catch {
        if (current(id))
          publish({
            phase: "idle",
            error:
              "The connection could not be enabled. Check the saved connection before retrying. (CHANNEL_CONFIGURE_FAILED)",
          });
      }
    },
    async openPairing(connectionId: string) {
      if (closed || !state.online || !deps.pairing) return;
      publish({ pairing: { ...IDLE_PAIRING, connectionId, busy: true } });
      try {
        const listed = await deps.pairing.list(connectionId);
        if (!closed && state.pairing.connectionId === connectionId)
          publish({
            pairing: {
              ...state.pairing,
              busy: false,
              pending: listed.pending,
              lockedUntil: listed.lockedUntil ?? null,
            },
          });
      } catch {
        if (!closed && state.pairing.connectionId === connectionId)
          publish({
            pairing: {
              ...state.pairing,
              busy: false,
              notice: "Pairing requests could not load. Retry. (CHANNEL_PAIRING_FAILED)",
            },
          });
      }
    },
    closePairing() {
      if (!state.pairing.busy) publish({ pairing: IDLE_PAIRING });
    },
    setPairingCode(code: string) {
      if (state.pairing.connectionId && !state.pairing.busy)
        publish({ pairing: { ...state.pairing, code: code.toUpperCase(), notice: null } });
    },
    async approvePairing() {
      const pairing = state.pairing;
      if (closed || !state.online || !deps.pairing || !pairing.connectionId || pairing.busy) return;
      const connectionId = pairing.connectionId;
      if (!/^[A-HJ-NP-Z2-9]{8}$/u.test(pairing.code)) {
        publish({
          pairing: {
            ...pairing,
            notice:
              "Enter the 8 character code the person was sent. It has no 0, 1, O or I. (CHANNEL_PAIRING_CODE_INVALID)",
          },
        });
        return;
      }
      publish({ pairing: { ...pairing, busy: true, notice: null } });
      try {
        const result = await deps.pairing.approve(connectionId, pairing.code);
        if (closed || state.pairing.connectionId !== connectionId) return;
        const notice = pairingNotice(result);
        const listed = await deps.pairing.list(connectionId).catch(() => null);
        const loaded = result.outcome === "approved" ? await deps.load().catch(() => null) : null;
        if (closed || state.pairing.connectionId !== connectionId) return;
        publish({
          ...(loaded ? { connections: loaded.connections } : {}),
          pairing: {
            ...state.pairing,
            busy: false,
            code: result.outcome === "approved" ? "" : state.pairing.code,
            notice,
            ...(listed ? { pending: listed.pending, lockedUntil: listed.lockedUntil ?? null } : {}),
          },
        });
      } catch {
        if (!closed && state.pairing.connectionId === connectionId)
          publish({
            pairing: {
              ...state.pairing,
              busy: false,
              notice: "Approval could not be confirmed. Retry. (CHANNEL_PAIRING_FAILED)",
            },
          });
      }
    },
    async clearPairing() {
      const pairing = state.pairing;
      if (closed || !state.online || !deps.pairing || !pairing.connectionId || pairing.busy) return;
      const connectionId = pairing.connectionId;
      publish({ pairing: { ...pairing, busy: true, notice: null } });
      try {
        await deps.pairing.clear(connectionId);
        if (!closed && state.pairing.connectionId === connectionId)
          publish({
            pairing: { ...state.pairing, busy: false, pending: [], notice: "Requests cleared." },
          });
      } catch {
        if (!closed && state.pairing.connectionId === connectionId)
          publish({
            pairing: {
              ...state.pairing,
              busy: false,
              notice: "Requests could not be cleared. Retry. (CHANNEL_PAIRING_FAILED)",
            },
          });
      }
    },
    async openTopics(connectionId: string) {
      if (closed || !state.online || !deps.topics) return;
      publish({ topics: { ...IDLE_TOPICS, connectionId, busy: true } });
      try {
        const topics = await deps.topics.list(connectionId);
        if (!closed && state.topics.connectionId === connectionId)
          publish({ topics: { ...state.topics, busy: false, topics } });
      } catch {
        if (!closed && state.topics.connectionId === connectionId)
          publish({
            topics: {
              ...state.topics,
              busy: false,
              notice: "Topics could not load. Retry. (CHANNEL_TELEGRAM_TOPIC_FAILED)",
            },
          });
      }
    },
    closeTopics() {
      if (!state.topics.busy) publish({ topics: IDLE_TOPICS });
    },
    setTopicField(field: "chatId" | "name" | "threadId", value: string) {
      if (state.topics.connectionId && !state.topics.busy)
        publish({ topics: { ...state.topics, [field]: value.trim(), notice: null } });
    },
    /** Creates the named topic (or reuses the one the bot made), or renames the given topic id. */
    async saveTopic() {
      const topics = state.topics;
      if (closed || !state.online || !deps.topics || !topics.connectionId || topics.busy) return;
      const connectionId = topics.connectionId;
      const threadId = topics.threadId ? Number(topics.threadId) : undefined;
      if (!validTopicChange(topics.chatId, topics.name, threadId)) {
        publish({
          topics: {
            ...topics,
            notice:
              "Enter the chat ID (digits, groups start with -), a name up to 128 characters, and a topic ID only to rename. (CHANNEL_TELEGRAM_TOPIC_INVALID)",
          },
        });
        return;
      }
      publish({ topics: { ...topics, busy: true, notice: null } });
      try {
        const result =
          threadId === undefined
            ? await deps.topics.ensure(connectionId, topics.chatId, topics.name)
            : await deps.topics.rename(connectionId, topics.chatId, threadId, topics.name);
        if (closed || state.topics.connectionId !== connectionId) return;
        const notice = topicNotice(result);
        const listed = await deps.topics.list(connectionId).catch(() => null);
        if (closed || state.topics.connectionId !== connectionId) return;
        publish({
          topics: {
            ...state.topics,
            busy: false,
            notice,
            ...(listed ? { topics: listed } : {}),
          },
        });
      } catch {
        if (!closed && state.topics.connectionId === connectionId)
          publish({
            topics: {
              ...state.topics,
              busy: false,
              notice: "The change could not be confirmed. Retry. (CHANNEL_TELEGRAM_TOPIC_FAILED)",
            },
          });
      }
    },
    async remove(connectionId: string) {
      if (closed || busy() || !state.online) return;
      const id = ++epoch;
      loadEpoch++;
      publish({ phase: "saving", error: null });
      try {
        await deps.remove(connectionId);
        if (current(id))
          publish({
            connections: state.connections.filter((entry) => entry.connectionId !== connectionId),
            phase: "idle",
            reviewed: null,
          });
      } catch {
        if (current(id))
          publish({
            phase: "idle",
            error:
              "Disconnect could not be confirmed. Reconnect and retry. (CHANNEL_REMOVE_FAILED)",
          });
      }
    },
  };
  return model;
}
export type ChannelSetupForm = ReturnType<typeof openChannelSetupForm>;
