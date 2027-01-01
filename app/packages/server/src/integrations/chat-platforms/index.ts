import { Chat, type Adapter, type Logger, type Message, type Thread } from "chat";
import { createTeamsAdapter } from "@chat-adapter/teams";
import { createDiscordAdapter } from "@chat-adapter/discord";
import { createTelegramAdapter } from "@chat-adapter/telegram";
import type { ChannelAgentConnectionStatus } from "@getpaseo/protocol/channel-agent";
import type {
  ChannelDelivery,
  ChannelTransportFactory,
} from "../../features/chat-agents/channel-agent/index.js";
import { AmbleDiscordAdapter } from "./discord-adapter.js";
import { createDiscordInteractionHook, createDiscordPromptSurface } from "./discord-prompts.js";
import {
  STALE_CARD_NOTICE,
  TELEGRAM_APPROVE_ACTION,
  TELEGRAM_APPROVE_ALWAYS_ACTION,
  TELEGRAM_APPROVE_SESSION_ACTION,
  TELEGRAM_DENY_ACTION,
  createTelegramCall,
  createCodeCardTracker,
  createTelegramPromptSurface,
  interceptTelegramCode,
  type TelegramCall,
} from "./telegram-prompts.js";
import {
  STOP_ENDED_NOTICE,
  TELEGRAM_STOP_ACTION,
  createTelegramLiveMessage,
  telegramLiveTimings,
  type TelegramLiveMessage,
  type TelegramLiveTimings,
  type TelegramStopRegistry,
} from "./telegram-live.js";
import { TELEGRAM_UNREADABLE_NOTICE, receiveTelegramAttachments } from "./telegram-files.js";
import { TELEGRAM_TOPIC_GONE, isPrivateTelegramChat, isTopicGoneError } from "./telegram-topics.js";
import {
  createTelegramTopicStore,
  createTopicFollow,
  directMessagesTopicOf,
  telegramSendRoute,
  type TelegramTopicStore,
} from "./telegram-topic-routing.js";
import {
  accessAdmits,
  evaluateAccess,
  type ChatKind,
} from "../../features/chat-agents/channel-agent/index.js";
import { PrivateFileChatState } from "./state.js";
import { createTeamsTokenVerifier, trustedTeamsServiceUrl } from "./teams-auth.js";
import { createTeamsReferenceStore, type TeamsConversationReference } from "./teams-references.js";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import { readPlatformText } from "./body.js";
import { createSplitPasteMerger } from "./split-paste.js";
import type { ExtraPlatformDependencies } from "./extra-common.js";
import { createEmailTransport } from "./email.js";
import { createSmsTransport } from "./sms.js";
import { createIrcTransport } from "./irc.js";
import { createDingTalkTransport } from "./dingtalk.js";
import { createWeComTransport } from "./wecom.js";
import { createQqTransport } from "./qq.js";
import { createFeishuTransport } from "./feishu.js";
import { createRocketChatTransport } from "./rocketchat.js";
import { createZulipTransport } from "./zulip.js";
import { createWebexTransport } from "./webex.js";
import { createLineTransport } from "./line.js";
import { createMatrixTransport } from "./matrix.js";
import { createMattermostTransport } from "./mattermost.js";
import { createGoogleChatTransport } from "./google-chat.js";
import { createWhatsAppCloudTransport } from "./whatsapp-cloud.js";
import { createNextcloudTalkTransport } from "./nextcloud-talk.js";
import { createSynologyChatTransport } from "./synology-chat.js";
import { createBlueBubblesTransport } from "./bluebubbles.js";

interface FactoryDependencies {
  teams?: typeof createTeamsAdapter;
  discord?: typeof createDiscordAdapter;
  telegram?: typeof createTelegramAdapter;
  createChat?: (config: ConstructorParameters<typeof Chat>[0]) => Chat;
  verifyTeamsToken?: ReturnType<typeof createTeamsTokenVerifier>;
  fetch?: typeof fetch;
  /** Telegram polling-recovery probe interval; tests shorten it. */
  telegramRecoveryDelayMs?: number;
  /** Quiet wait for the continuation of a split Telegram paste; tests shorten it. */
  telegramSplitPasteQuietMs?: number;
  /** When the working message appears and how often it is edited; tests shorten them. */
  telegramLiveTimings?: TelegramLiveTimings;
  extra?: ExtraPlatformDependencies;
}
const delay = (signal: AbortSignal, milliseconds: number) =>
  sleep(milliseconds, undefined, { signal }).catch(() => undefined);
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
type NotifyTarget = Parameters<NonNullable<ReturnType<ChannelTransportFactory>["notify"]>>[0];
const TELEGRAM_APPROVAL_SCOPE: Partial<Record<string, "session" | "always">> = {
  [TELEGRAM_APPROVE_SESSION_ACTION]: "session",
  [TELEGRAM_APPROVE_ALWAYS_ACTION]: "always",
};
/** Commands Telegram delivers as slash commands rather than as messages. */
const TELEGRAM_COMMANDS = ["/stop", "/new", "/status", "/restart"];
const TELEGRAM_BARE_COMMAND = /^(?:\/?stop|\/(?:new|status|restart))(?:@\w+)?$/iu;
type InboundAttached = Pick<ChannelDelivery["message"], "images" | "files">;
const TEAMS_CHAT_KIND = { personal: "dm", channel: "group", groupChat: "group" } as const;
function teamsConversationType(value: unknown): keyof typeof TEAMS_CHAT_KIND | undefined {
  return value === "personal" || value === "channel" || value === "groupChat" ? value : undefined;
}

/** Real platform transports. No model execution, account authority or import-time listeners. */
export function createChatPlatformTransportFactory(
  deps: FactoryDependencies = {},
): ChannelTransportFactory {
  return (options) => {
    const config = options.connection;
    // Platforms implemented directly (no chat SDK adapter) share one admission model.
    const extra = {
      matrix: createMatrixTransport,
      mattermost: createMattermostTransport,
      "google-chat": createGoogleChatTransport,
      "whatsapp-cloud": createWhatsAppCloudTransport,
      email: createEmailTransport,
      sms: createSmsTransport,
      line: createLineTransport,
      webex: createWebexTransport,
      zulip: createZulipTransport,
      rocketchat: createRocketChatTransport,
      feishu: createFeishuTransport,
      dingtalk: createDingTalkTransport,
      wecom: createWeComTransport,
      qq: createQqTransport,
      irc: createIrcTransport,
      "nextcloud-talk": createNextcloudTalkTransport,
      "synology-chat": createSynologyChatTransport,
      imessage: createBlueBubblesTransport,
    }[config.platform as string];
    if (extra) return extra(options, { fetch: deps.fetch, ...deps.extra });
    const lifetime = new AbortController();
    const signal = AbortSignal.any([options.signal, lifetime.signal]);
    let closed = false,
      started = false,
      /** Set by a host drain: Telegram polling is not (re)started after this. */
      inboundStopped = false;
    let state: ChannelAgentConnectionStatus["state"] = "starting";
    let diagnosticCode: string | undefined;
    let chat: Chat | undefined;
    let sdkState: PrivateFileChatState | undefined;
    let adapter:
      | ReturnType<typeof createTeamsAdapter>
      | ReturnType<typeof createDiscordAdapter>
      | ReturnType<typeof createTelegramAdapter>
      | undefined;
    let gateway: Promise<void> | undefined;
    let telegramCall: TelegramCall | undefined;
    // Topic bookkeeping: a just-created topic's thread-less opener
    // follows it, and a message from a channel's DM topic is answered in that topic.
    const topicFollow = createTopicFollow();
    const routeOf = new WeakMap<object, { adopted?: number; direct?: number }>();
    let topicStore: TelegramTopicStore | undefined;
    const teamsReferences = createTeamsReferenceStore({
      file: path.join(options.directory, "teams-conversations.json"),
    });
    let teamsReference: TeamsConversationReference | undefined;
    const background = new Set<Promise<unknown>>();
    const codeCards = createCodeCardTracker();
    const stops: TelegramStopRegistry = new Map();
    const splitPaste = createSplitPasteMerger({ quietMs: deps.telegramSplitPasteQuietMs });
    const verifyTeams = deps.verifyTeamsToken ?? createTeamsTokenVerifier();
    const setState = (value: typeof state, code?: string) => {
      if (!closed) {
        state = value;
        diagnosticCode = code;
      }
    };
    // SDK logs can contain raw platform errors, credentials and, while an in-chat code prompt is
    // open, the message carrying the code (the SDK logs raw updates at debug level). Every level
    // is discarded except exact lifecycle transitions, whatever level the SDK is set to emit.
    // Keep only known
    // lifecycle transitions; callers receive a fixed diagnostic, never raw text.
    const logger: Logger = {
      child: () => logger,
      debug: () => undefined,
      warn: (message) => {
        if (message === "Telegram polling request failed") {
          setState("failed", "CHANNEL_TELEGRAM_POLLING_FAILED");
          // The SDK retries with backoff but reports no recovery; probe so a quiet
          // bot does not stay "failed" after a transient network or API outage.
          if (config.credentials.platform === "telegram")
            recoverTelegram(config.credentials.botToken);
        }
      },
      info: (message) => {
        if (message === "Discord Gateway connected") setState("online");
      },
      error: () => setState("failed", "CHANNEL_PLATFORM_UNAVAILABLE"),
    };
    const waitUntil = (task: Promise<unknown>) => {
      background.add(task);
      void task
        .catch(() => setState("failed", "CHANNEL_PLATFORM_UNAVAILABLE"))
        .finally(() => background.delete(task));
    };
    const allowedAuthor = (message: Message) =>
      !message.author.isMe && message.author.isBot === false && !message.author.isSystem;
    interface InboundRoute {
      channelId: string;
      workspaceId: string;
      chatKind: ChatKind;
      topicId: number | undefined;
    }
    type ReceiveTelegramAdapter = ReturnType<typeof createTelegramAdapter>;
    /**
     * Topic bookkeeping reads metadata only. A creation records the topic for its creator (an
     * approved sender in a private chat); the message itself never reaches the agent.
     */
    function followTelegramTopic(message: Message, raw: Record<string, unknown>) {
      const rawChat = record(raw.chat);
      const chatId = typeof rawChat.id === "number" ? String(rawChat.id) : "";
      const sentAt = typeof raw.date === "number" ? raw.date : undefined;
      const messageId = typeof raw.message_id === "number" ? raw.message_id : undefined;
      if (!chatId || sentAt === undefined || messageId === undefined) return;
      if (!isPrivateTelegramChat(chatId)) return;
      const adopted = topicFollow.admit({
        chatId,
        messageId,
        userId: message.author.userId,
        sentAt,
        threadId: typeof raw.message_thread_id === "number" ? raw.message_thread_id : undefined,
        createdTopic: raw.forum_topic_created !== undefined,
        trusted: accessAdmits(config, {
          userId: message.author.userId,
          channelId: chatId,
          chatKind: "dm",
        }),
      });
      if (adopted) routeOf.set(message, { adopted: Number(adopted) });
    }
    function resolveTelegramRoute(
      thread: Thread,
      message: Message,
      raw: Record<string, unknown>,
    ): InboundRoute {
      const target = (adapter as ReceiveTelegramAdapter).decodeThreadId(thread.id);
      const adopted = routeOf.get(message)?.adopted;
      const direct = directMessagesTopicOf(raw);
      if (direct) routeOf.set(message, { ...routeOf.get(message), direct });
      return {
        channelId: target.chatId,
        workspaceId: target.chatId,
        chatKind: isPrivateTelegramChat(target.chatId) ? "dm" : "group",
        topicId: (target as { messageThreadId?: number }).messageThreadId ?? adopted,
      };
    }
    function resolveDiscordRoute(thread: Thread): InboundRoute {
      const target = (adapter as ReturnType<typeof createDiscordAdapter>).decodeThreadId(thread.id);
      return {
        channelId: target.threadId ?? target.channelId,
        workspaceId: target.guildId,
        chatKind: target.guildId === "@me" ? "dm" : "group",
        topicId: undefined,
      };
    }
    function resolveTeamsRoute(thread: Thread, raw: Record<string, unknown>) {
      const target = (adapter as ReturnType<typeof createTeamsAdapter>).decodeThreadId(thread.id);
      const data = record(raw.channelData),
        tenant = record(data.tenant);
      if (
        config.credentials.platform !== "microsoft-teams" ||
        tenant.id !== config.credentials.tenantId
      )
        return undefined;
      const channelRef = record(data.channel).id;
      const serviceUrl = trustedTeamsServiceUrl(target.serviceUrl);
      const conversationType = teamsConversationType(record(raw.conversation).conversationType);
      teamsReference = {
        conversationId: target.conversationId,
        serviceUrl,
        ...(conversationType ? { conversationType } : {}),
      };
      const route: InboundRoute = {
        channelId: typeof channelRef === "string" ? channelRef : target.conversationId,
        workspaceId: config.credentials.tenantId,
        chatKind: conversationType ? TEAMS_CHAT_KIND[conversationType] : "unknown",
        topicId: undefined,
      };
      return route;
    }
    function resolveRoute(thread: Thread, message: Message, raw: Record<string, unknown>) {
      if (config.platform === "telegram") return resolveTelegramRoute(thread, message, raw);
      if (config.platform === "discord") return resolveDiscordRoute(thread);
      return resolveTeamsRoute(thread, raw);
    }
    /** Authorize from metadata alone, before the text is read (ADR-0202). */
    async function authorizeInbound(thread: Thread, message: Message, route: InboundRoute) {
      const { channelId, chatKind, topicId } = route;
      const decision = evaluateAccess(config, {
        userId: message.author.userId,
        channelId,
        chatKind,
        topicId,
      });
      if (decision.kind === "pair") {
        // Only a code is ever sent, to the sender's own direct message; their text is not read.
        const reply = await options.pairing?.request({
          userId: message.author.userId,
          channelId,
        });
        if (reply && !closed && !signal.aborted) await thread.post({ raw: reply });
        return false;
      }
      // Only a conversation that passed access control is remembered as a place to send notices.
      if (decision.kind === "admit" && teamsReference)
        await teamsReferences.remember(channelId, teamsReference);
      if (decision.kind !== "admit") {
        // A refused direct message: the host may warn the owner; the sender hears nothing.
        if (chatKind === "dm")
          options.pairing?.ignored?.({ userId: message.author.userId, channelId });
        return false;
      }
      return true;
    }
    type TelegramSurface =
      | { intercepted: true }
      | { intercepted: false; surface: ChannelDelivery["prompts"] };
    async function telegramPromptSurface(input: {
      thread: Thread;
      message: Message;
      raw: Record<string, unknown>;
      inputText: string;
      route: InboundRoute;
      prompts: NonNullable<typeof options.prompts>;
      call: TelegramCall;
    }): Promise<TelegramSurface> {
      const { thread, message, raw, inputText, route, prompts, call } = input;
      const target = (adapter as ReceiveTelegramAdapter).decodeThreadId(thread.id) as {
        chatId: string;
        messageThreadId?: number;
      };
      // In a group only a reply to the card by its author is the code (any message from them
      // would otherwise be eaten); in a private chat their next message is. A reply to a card
      // that has ended still goes through the intercept so it is deleted, never given to the agent.
      const repliedTo = codeCards.find(
        target.chatId,
        record(raw.reply_to_message).message_id,
        message.author.userId,
      );
      const privateChat = isPrivateTelegramChat(target.chatId);
      const token =
        repliedTo ??
        (privateChat
          ? prompts.liveCodeTokenFor({
              platform: "telegram",
              channelId: route.channelId,
              userId: message.author.userId,
            })
          : undefined);
      const messageId = raw.message_id;
      if (
        token &&
        typeof messageId === "number" &&
        inputText.trim() &&
        !TELEGRAM_BARE_COMMAND.test(inputText.trim())
      ) {
        await interceptTelegramCode(
          {
            prompts,
            call,
            ...(options.onDiagnostic ? { onDiagnostic: options.onDiagnostic } : {}),
            notify: async (text) => {
              await thread.post({ raw: text });
            },
          },
          {
            token,
            userId: message.author.userId,
            chatId: target.chatId,
            messageId,
            text: inputText,
          },
        );
        return { intercepted: true };
      }
      return {
        intercepted: false,
        surface: createTelegramPromptSurface({
          call,
          chatId: target.chatId,
          ...(route.topicId ? { messageThreadId: route.topicId } : {}),
          ...(!privateChat && typeof messageId === "number" ? { anchorMessageId: messageId } : {}),
          onCodeCard: (cardId, cardToken) =>
            codeCards.record({
              chatId: target.chatId,
              messageId: cardId,
              token: cardToken,
              userId: message.author.userId,
            }),
        }),
      };
    }
    async function deliverInbound(input: {
      thread: Thread;
      message: Message;
      route: InboundRoute;
      inputText: string;
      surface: ChannelDelivery["prompts"];
      attached: InboundAttached;
    }) {
      const { thread, message, route, inputText, surface, attached } = input;
      if (inputText.length > 40_000 || !Number.isFinite(message.metadata.dateSent.getTime()))
        throw new Error("CHANNEL_MESSAGE_INVALID");
      setState("online");
      const deliver = async (text: string) => {
        if (closed || signal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
        if (text.length > 40_000) throw new Error("CHANNEL_MESSAGE_INVALID");
        await dispatch(
          thread,
          message,
          route.workspaceId,
          route.channelId,
          text,
          surface,
          route.chatKind,
          attached,
        );
      };
      // Only authorized senders reach this point, so unauthorized text is never held.
      if (config.platform === "telegram")
        await splitPaste.offer({
          key: JSON.stringify([thread.id, message.author.userId]),
          text: inputText,
          deliver,
          bypass:
            TELEGRAM_BARE_COMMAND.test(inputText.trim()) || !!attached.images || !!attached.files,
        });
      else await deliver(inputText);
    }
    async function receive(thread: Thread, message: Message, inputText = message.text) {
      if (closed || signal.aborted || !adapter || !allowedAuthor(message)) return;
      const raw = record(message.raw);
      if (config.platform === "telegram") followTelegramTopic(message, raw);
      const attachments = telegramAttachments(message, raw);
      if (!inputText.trim() && !attachments.length) return;
      const route = resolveRoute(thread, message, raw);
      if (!route || !(await authorizeInbound(thread, message, route))) return;
      // Authorized above, before the text was read. While this author has an open code prompt,
      // their next message is the code: it is taken here, before batching and before the host
      // records a durable receipt, so it never reaches the agent, a receipt, or a log.
      const prompts = options.prompts;
      let surface: ChannelDelivery["prompts"];
      if (config.platform === "telegram" && prompts && telegramCall) {
        const outcome = await telegramPromptSurface({
          thread,
          message,
          raw,
          inputText,
          route,
          prompts,
          call: telegramCall,
        });
        if (outcome.intercepted) return;
        surface = outcome.surface;
      } else if (config.platform === "discord" && prompts) {
        surface = createDiscordPromptSurface({ thread });
      }
      // Downloaded only now: the sender is admitted and this is not a one-time code.
      const received = await receiveAttached(thread, inputText, attachments);
      if (!received) return;
      await deliverInbound({
        thread,
        message,
        route,
        inputText: received.text,
        surface,
        attached: received.attached,
      });
    }
    const telegramAttachments = (message: Message, raw: Record<string, unknown>) =>
      config.platform === "telegram" && !raw.sticker ? (message.attachments ?? []) : [];
    async function receiveAttached(
      thread: Thread,
      inputText: string,
      attachments: Message["attachments"],
    ): Promise<{ text: string; attached: InboundAttached } | undefined> {
      if (!attachments.length) return { text: inputText, attached: {} };
      if (config.credentials.platform !== "telegram" || !telegramCall) return undefined;
      const { images, files, skipped } = await receiveTelegramAttachments({
        attachments,
        token: config.credentials.botToken,
        call: telegramCall,
        fetch: deps.fetch ?? fetch,
        signal,
      });
      if (!images.length && !files.length && !inputText.trim()) {
        await thread.post({ raw: TELEGRAM_UNREADABLE_NOTICE });
        return undefined;
      }
      const label = files.length
        ? `[File: ${files.map((file) => file.name).join(", ")}]`
        : "[Photo]";
      const note = skipped ? "\n\n[An attachment could not be received.]" : "";
      return {
        text: `${inputText.trim() || label}${note}`,
        attached: {
          ...(images.length ? { images } : {}),
          ...(files.length ? { files } : {}),
        },
      };
    }
    async function dispatch(
      thread: Thread,
      message: Message,
      workspaceId: string,
      channelId: string,
      inputText: string,
      surface: ChannelDelivery["prompts"],
      chatKind: ChatKind,
      attached: InboundAttached,
    ) {
      let live: TelegramLiveMessage | undefined;
      await options.onMessage({
        message: {
          eventId: message.id,
          platform: config.platform,
          workspaceId,
          channelId,
          threadId: thread.id,
          userId: message.author.userId,
          text: inputText,
          occurredAt: message.metadata.dateSent.toISOString(),
          chatKind,
          ...attached,
        },
        ...(config.platform === "telegram" && telegramCall
          ? {
              progress: (stop: () => Promise<void>) =>
                (live = telegramProgress(thread, message, telegramCall!, stop)),
            }
          : {}),
        ...(surface ? { prompts: surface } : {}),
        reply: async (text, replySignal) => {
          if (closed || signal.aborted || replySignal.aborted)
            throw new Error("CHANNEL_GRANT_REVOKED");
          // A conservative plain-text chunk fits every selected platform, avoids
          // mention expansion and preserves output beyond a single native cap.
          const plain = config.platform === "discord" ? text.replaceAll("@", "@\u200b") : text;
          let first = true;
          for (const part of splitReply(plain)) {
            if (closed || signal.aborted || replySignal.aborted)
              throw new Error("CHANNEL_GRANT_REVOKED");
            if (first && (await live?.settle(part))) {
              first = false;
              continue;
            }
            if (config.platform === "telegram") await postTelegram(thread, message, part, first);
            else await thread.post({ raw: part });
            first = false;
          }
        },
      });
      if (!closed && !signal.aborted) await thread.subscribe();
    }
    function telegramRoute(thread: Thread, message: Message) {
      const target = (adapter as ReturnType<typeof createTelegramAdapter>).decodeThreadId(
        thread.id,
      ) as { chatId: string; messageThreadId?: number };
      const routing = routeOf.get(message);
      const route = telegramSendRoute({
        chatId: target.chatId,
        messageThreadId: target.messageThreadId ?? routing?.adopted,
        directMessagesTopicId: routing?.direct,
      });
      return { target, routing, route };
    }
    function telegramProgress(
      thread: Thread,
      message: Message,
      call: TelegramCall,
      stop: () => Promise<void>,
    ) {
      const { target, route } = telegramRoute(thread, message);
      const messageId = record(message.raw).message_id;
      return createTelegramLiveMessage({
        call,
        chatId: target.chatId,
        userId: message.author.userId,
        route: { ...route },
        ...(config.replyAnchor === true && typeof messageId === "number"
          ? { anchorMessageId: messageId }
          : {}),
        stops,
        stop,
        signal,
        timings:
          deps.telegramLiveTimings ?? telegramLiveTimings(isPrivateTelegramChat(target.chatId)),
      });
    }
    /**
     * One Telegram reply part. With the reply anchor on, the first part replies to the message
     * that started the turn. A topic that no longer exists is retried once in a private chat
     * without the route or the anchor (so the answer reaches the chat root); in a group the
     * reply is not posted anywhere else.
     */
    async function postTelegram(thread: Thread, message: Message, text: string, first: boolean) {
      const { target, routing, route } = telegramRoute(thread, message);
      const messageId = record(message.raw).message_id;
      const anchored = config.replyAnchor === true && first && typeof messageId === "number";
      const routed = Object.keys(route).length > 0;
      try {
        // The SDK thread only knows the topic in its own id: an adopted or native DM topic needs
        // the direct call.
        const sdkRoutes = !routing?.adopted && !routing?.direct;
        if ((!anchored && sdkRoutes) || !telegramCall)
          return await thread.post({ raw: text }).then(() => undefined);
        await telegramCall("sendMessage", {
          chat_id: target.chatId,
          text,
          ...route,
          ...(anchored
            ? { reply_parameters: { message_id: messageId, allow_sending_without_reply: true } }
            : {}),
        });
      } catch (error) {
        if (!routed || !isTopicGoneError(error) || !telegramCall) throw error;
        if (typeof route.message_thread_id === "number")
          topicStore?.forget(String(target.chatId), route.message_thread_id);
        if (!isPrivateTelegramChat(target.chatId))
          throw new Error(TELEGRAM_TOPIC_GONE, { cause: error });
        await telegramCall("sendMessage", { chat_id: target.chatId, text });
      }
    }
    async function discordLoop(discord: ReturnType<typeof createDiscordAdapter>) {
      while (!signal.aborted) {
        let task: Promise<unknown> | undefined;
        const response = await discord.startGatewayListener(
          {
            waitUntil: (value) => {
              task = value;
              waitUntil(value);
            },
            propagateHandlerErrors: true,
          },
          30 * 60_000,
          signal,
        );
        if (!response.ok || !task) {
          setState("failed", "CHANNEL_DISCORD_GATEWAY_FAILED");
          return;
        }
        await task.catch(() => undefined);
        if (!signal.aborted) {
          setState("starting");
          await delay(signal, 5_000);
        }
      }
    }
    let recovering = false;
    function recoverTelegram(token: string) {
      if (recovering || closed) return;
      recovering = true;
      void (async () => {
        try {
          let wait = deps.telegramRecoveryDelayMs ?? 10_000;
          while (!signal.aborted) {
            await delay(signal, wait);
            if (signal.aborted) return;
            try {
              const webhookPresent = await checkTelegramWebhook(token);
              if (signal.aborted) return;
              // Only a still-failed polling state recovers; a webhook set meanwhile is
              // the same operator-owned conflict reported at startup.
              if (webhookPresent) setState("setup_required", "CHANNEL_TELEGRAM_WEBHOOK_PRESENT");
              else if (diagnosticCode === "CHANNEL_TELEGRAM_POLLING_FAILED") setState("online");
              return;
            } catch {
              wait = Math.min(wait * 2, 60_000);
            }
          }
        } finally {
          recovering = false;
        }
      })();
    }
    async function checkTelegramWebhook(token: string) {
      const checkSignal = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
      const result = await (deps.fetch ?? fetch)(
        `https://api.telegram.org/bot${token}/getWebhookInfo`,
        {
          redirect: "error",
          signal: checkSignal,
        },
      );
      const text = await readPlatformText(result, checkSignal);
      if (!result.ok || Buffer.byteLength(text) > 65_536)
        throw new Error("CHANNEL_TELEGRAM_SETUP_FAILED");
      const payload = record(JSON.parse(text));
      if (payload.ok !== true) throw new Error("CHANNEL_TELEGRAM_SETUP_FAILED");
      return !!record(payload.result).url;
    }
    async function notifyTelegram(target: NotifyTarget, part: string, call: TelegramCall) {
      const route = target.threadId
        ? ((adapter as ReturnType<typeof createTelegramAdapter>).decodeThreadId(
            target.threadId,
          ) as { messageThreadId?: number })
        : {};
      try {
        await call("sendMessage", {
          chat_id: target.channelId,
          text: part,
          ...(route.messageThreadId ? { message_thread_id: route.messageThreadId } : {}),
        });
      } catch (error) {
        // A private chat whose topic is gone still gets the message at the chat root.
        if (!route.messageThreadId || !isTopicGoneError(error)) throw error;
        topicStore?.forget(target.channelId, route.messageThreadId);
        if (!isPrivateTelegramChat(target.channelId))
          throw new Error(TELEGRAM_TOPIC_GONE, { cause: error });
        await call("sendMessage", { chat_id: target.channelId, text: part });
      }
    }
    async function notifyDiscord(target: NotifyTarget, part: string) {
      const discord = adapter as ReturnType<typeof createDiscordAdapter>;
      if (target.threadId && chat) await chat.thread(target.threadId).post({ raw: part });
      else
        await discord.postChannelMessage(
          discord.encodeThreadId({ guildId: "@me", channelId: target.channelId }),
          { raw: part },
        );
    }
    async function notifyTeams(target: NotifyTarget, part: string) {
      // Teams has no chat id to post to: the conversation reference learned from an admitted
      // message is the address. The service URL is re-checked against the trusted hosts.
      const reference = await teamsReferences.get(target.channelId);
      if (!reference) throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
      const teams = adapter as ReturnType<typeof createTeamsAdapter>;
      await teams.postChannelMessage(
        teams.encodeThreadId({
          conversationId: reference.conversationId,
          serviceUrl: trustedTeamsServiceUrl(reference.serviceUrl),
          ...(reference.conversationType ? { conversationType: reference.conversationType } : {}),
        }),
        { raw: part },
      );
    }
    type TelegramCredentials = Extract<typeof config.credentials, { platform: "telegram" }>;
    type DiscordCredentials = Extract<typeof config.credentials, { platform: "discord" }>;
    type TeamsCredentials = Extract<typeof config.credentials, { platform: "microsoft-teams" }>;
    /** Creates the Telegram adapter and call; false when startup must stop here. */
    async function setUpTelegram(credentials: TelegramCredentials) {
      const webhookPresent = await checkTelegramWebhook(credentials.botToken);
      if (signal.aborted) return false;
      if (webhookPresent) {
        setState("setup_required", "CHANNEL_TELEGRAM_WEBHOOK_PRESENT");
        return false;
      }
      topicStore = await createTelegramTopicStore({
        file: path.join(options.directory, "telegram-topics.json"),
        call: (method, params) => {
          if (!telegramCall) throw new Error("CHANNEL_PLATFORM_UNAVAILABLE");
          return telegramCall(method, params);
        },
      });
      adapter = (deps.telegram ?? createTelegramAdapter)({
        botToken: credentials.botToken,
        mode: "polling",
        longPolling: {
          deleteWebhook: false,
          dropPendingUpdates: false,
          timeout: 20,
          limit: 25,
        },
        // Under pairing a stranger must reach `receive` (metadata only) to be offered a code,
        // and with a home channel the owner hears about an ignored stranger's DM. Every path
        // after that applies the full access policy, so this filter is only an extra layer
        // and is dropped just for those cases.
        allowedUserIds:
          config.dmPolicy === "pairing" || (config.homeChannelIds?.length ?? 0) > 0
            ? []
            : config.allowedUserIds,
        apiUrl: "https://api.telegram.org",
        userName: "",
        secretToken: "",
        allowUnverifiedWebhooks: false,
        businessMode: false,
        mentionOnReply: true,
        nativeStreaming: false,
        logger,
      });
      telegramCall = createTelegramCall({
        token: credentials.botToken,
        fetch: deps.fetch ?? fetch,
        signal,
      });
      return true;
    }
    function createDiscordTransportAdapter(credentials: DiscordCredentials) {
      const discordConfig = {
        botToken: credentials.botToken,
        applicationId: credentials.applicationId,
        publicKey: credentials.publicKey ?? "",
        apiUrl: "https://discord.com/api/v10",
        userName: "Amble",
        respondToChannelIds: config.allowedChannelIds,
        mentionRoleIds: [],
        respondToGlobalMentions: false,
        logger,
      };
      if (deps.discord || !options.prompts)
        return (deps.discord ?? createDiscordAdapter)(discordConfig);
      return new AmbleDiscordAdapter(
        discordConfig,
        createDiscordInteractionHook({
          prompts: options.prompts,
          ...(options.onDiagnostic ? { onDiagnostic: options.onDiagnostic } : {}),
          allowedUserIds: config.allowedUserIds,
          allowedChannelIds: config.allowedChannelIds,
          admits: (userId, channelId, chatKind) =>
            accessAdmits(config, { userId, channelId, chatKind }),
        }),
      );
    }
    /** Creates the Teams adapter; false when the callback URL is not configured. */
    function setUpTeams(credentials: TeamsCredentials) {
      if (
        !config.publicWebhookUrl ||
        new URL(config.publicWebhookUrl).pathname !== `/api/channel-agent/${config.connectionId}`
      ) {
        setState("setup_required", "CHANNEL_TEAMS_CALLBACK_REQUIRED");
        return false;
      }
      adapter = (deps.teams ?? createTeamsAdapter)({
        appId: credentials.appId,
        appPassword: credentials.appPassword,
        appTenantId: credentials.tenantId,
        appType: "SingleTenant",
        apiUrl: "",
        userName: "Amble",
        logger,
      });
      return true;
    }
    /** Builds the platform adapter; false when startup must stop here (state already set). */
    async function setUpAdapter() {
      const credentials = config.credentials;
      if (credentials.platform === "telegram") return setUpTelegram(credentials);
      if (credentials.platform === "discord") {
        adapter = createDiscordTransportAdapter(credentials);
        return true;
      }
      // Direct platforms are dispatched before this point; only Teams reaches here.
      if (credentials.platform !== "microsoft-teams")
        throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
      return setUpTeams(credentials);
    }
    /**
     * Approval buttons. The sender is checked against the allowlist and chat first; the broker
     * then binds the token to the turn author. A card from before a restart matches nothing and
     * is refused.
     */
    function registerTelegramApprovals(
      sdkChat: Chat,
      prompts: NonNullable<typeof options.prompts>,
    ) {
      sdkChat.onAction(
        [
          TELEGRAM_APPROVE_ACTION,
          TELEGRAM_APPROVE_SESSION_ACTION,
          TELEGRAM_APPROVE_ALWAYS_ACTION,
          TELEGRAM_DENY_ACTION,
        ],
        async (event) => {
          if (closed || signal.aborted || !adapter || !telegramCall) return;
          const target = (adapter as ReturnType<typeof createTelegramAdapter>).decodeThreadId(
            event.threadId,
          );
          if (
            event.user.isBot ||
            !accessAdmits(config, {
              userId: event.user.userId,
              channelId: target.chatId,
              chatKind: isPrivateTelegramChat(target.chatId) ? "dm" : "group",
              topicId: (target as { messageThreadId?: number }).messageThreadId,
            }) ||
            !event.value
          )
            return;
          const outcome = prompts.decide({
            token: event.value,
            platform: "telegram",
            userId: event.user.userId,
            approve: event.actionId !== TELEGRAM_DENY_ACTION,
            scope: TELEGRAM_APPROVAL_SCOPE[event.actionId] ?? "once",
          });
          if (outcome !== "accepted")
            await telegramCall("sendMessage", {
              chat_id: target.chatId,
              text: outcome === "wrong_author" ? "That request is not yours." : STALE_CARD_NOTICE,
            }).catch(() => undefined);
        },
      );
    }
    /** The Stop button on the working message: only the turn's author may press it. */
    function registerTelegramStop(sdkChat: Chat) {
      sdkChat.onAction([TELEGRAM_STOP_ACTION], async (event) => {
        if (closed || signal.aborted || !adapter || !telegramCall) return;
        const target = (adapter as ReturnType<typeof createTelegramAdapter>).decodeThreadId(
          event.threadId,
        );
        if (
          event.user.isBot ||
          !accessAdmits(config, {
            userId: event.user.userId,
            channelId: target.chatId,
            chatKind: isPrivateTelegramChat(target.chatId) ? "dm" : "group",
            topicId: (target as { messageThreadId?: number }).messageThreadId,
          })
        )
          return;
        const request = event.value ? stops.get(event.value) : undefined;
        if (request?.chatId === target.chatId && request.userId === event.user.userId)
          return request.stop();
        await telegramCall("sendMessage", {
          chat_id: target.chatId,
          text: request ? "That request is not yours." : STOP_ENDED_NOTICE,
        }).catch(() => undefined);
      });
    }
    /** Wires the message, slash-command and approval handlers onto a fresh SDK chat. */
    function registerChatHandlers(sdkChat: Chat) {
      // Handler argument three belongs to the SDK (message context or DM
      // channel). Keep it separate from our explicit slash-command text.
      const receiveMessage = (thread: Thread, message: Message) => receive(thread, message);
      sdkChat.onNewMention(receiveMessage);
      sdkChat.onSubscribedMessage(receiveMessage);
      sdkChat.onDirectMessage(receiveMessage);
      // Telegram routes native slash commands separately from messages.
      // Re-enter the same authenticated sender/thread admission for Amble's own commands.
      for (const command of TELEGRAM_COMMANDS)
        sdkChat.onSlashCommand(command, async (event) => {
          if (closed || signal.aborted || config.platform !== "telegram" || !chat || !adapter)
            return;
          const message = (adapter as ReturnType<typeof createTelegramAdapter>).parseMessage(
            event.raw as Parameters<ReturnType<typeof createTelegramAdapter>["parseMessage"]>[0],
          );
          const rest = event.text?.trim();
          await receive(
            chat.thread(message.threadId),
            message,
            rest ? `${command} ${rest}` : command,
          );
        });
      if (config.platform === "telegram") registerTelegramStop(sdkChat);
      if (config.platform === "telegram" && options.prompts)
        registerTelegramApprovals(sdkChat, options.prompts);
    }
    /** The state a connection settles in once the SDK has initialized. */
    function settleAfterInitialize(credentials: typeof config.credentials) {
      if (credentials.platform === "discord")
        gateway = discordLoop(adapter as ReturnType<typeof createDiscordAdapter>).catch(() =>
          setState("failed", "CHANNEL_DISCORD_GATEWAY_FAILED"),
        );
      else if (credentials.platform === "microsoft-teams")
        setState("setup_required", "CHANNEL_TEAMS_AWAITING_CALLBACK");
      // Polling may already have failed while the SDK initialized; the recovery
      // probe, not startup, decides when that clears.
      else if (state !== "failed") setState("online");
    }
    return {
      status: () => ({
        state: closed ? "disabled" : state,
        ...(diagnosticCode ? { diagnosticCode } : {}),
      }),
      /** Forum topics the bot owns in a chat (Telegram), remembered per chat across restarts. */
      topics:
        config.platform === "telegram"
          ? {
              list: () => topicStore?.all() ?? [],
              ensure: async (chatId: string, name: string) =>
                telegramCall && topicStore
                  ? topicStore.ensure(chatId, name)
                  : ({ ok: false, code: "CHANNEL_PLATFORM_UNAVAILABLE" } as const),
              rename: async (chatId: string, threadId: number, name: string) =>
                telegramCall && topicStore
                  ? topicStore.rename(chatId, threadId, name)
                  : ({ ok: false, code: "CHANNEL_PLATFORM_UNAVAILABLE" } as const),
            }
          : undefined,
      /** The restart "back online" notice and held-message replay (Telegram and Discord). */
      async notify(target, message, notifySignal) {
        if (closed || signal.aborted || notifySignal.aborted || !adapter)
          throw new Error("CHANNEL_GRANT_REVOKED");
        for (const part of splitReply(
          config.platform === "discord" ? message.replaceAll("@", "@​") : message,
        )) {
          if (config.platform === "telegram" && telegramCall)
            await notifyTelegram(target, part, telegramCall);
          else if (config.platform === "discord") await notifyDiscord(target, part);
          else if (config.platform === "microsoft-teams") await notifyTeams(target, part);
          else throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
        }
      },
      /**
       * During a host drain, stop getUpdates so
       * an update nobody will admit is never fetched (and acknowledged); it stays on Telegram for
       * the next start (`dropPendingUpdates` is off). Sending keeps working. A `/stop` or approval
       * tap sent after this point is therefore seen only after the restart.
       */
      ...(config.platform === "telegram"
        ? {
            async stopInbound() {
              inboundStopped = true;
              if (closed || !adapter) return;
              await (adapter as ReturnType<typeof createTelegramAdapter>).stopPolling();
            },
          }
        : {}),
      async start() {
        if (started || closed || signal.aborted) return;
        started = true;
        try {
          const credentials = config.credentials;
          if (!(await setUpAdapter()) || !adapter) return;
          sdkState = new PrivateFileChatState(options.directory);
          const chatConfig = {
            userName: "Amble",
            adapters: { [adapter.name]: adapter as Adapter },
            state: sdkState,
            concurrency: "concurrent" as const,
            // SDK dedupe happens before durable host admission. A zero TTL
            // leaves retry/deduplication with the host's persisted receipts.
            dedupeTtlMs: 0,
            logger,
            fallbackStreamingPlaceholderText: null,
          };
          chat = deps.createChat ? deps.createChat(chatConfig) : new Chat(chatConfig);
          registerChatHandlers(chat);
          await chat.initialize();
          if (closed || signal.aborted) {
            await chat.shutdown();
            return;
          }
          // A drain that began while the SDK was starting: polling must not keep running.
          if (inboundStopped && credentials.platform === "telegram")
            await (adapter as ReturnType<typeof createTelegramAdapter>).stopPolling();
          settleAfterInitialize(credentials);
        } catch {
          setState("failed", "CHANNEL_PLATFORM_START_FAILED");
        }
      },
      async stop() {
        if (closed) return;
        closed = true;
        splitPaste.close();
        lifetime.abort();
        await sdkState?.disconnect();
        await chat?.shutdown();
        if (gateway) await gateway.catch(() => undefined);
      },
      async handleWebhook(request) {
        if (
          closed ||
          signal.aborted ||
          !chat ||
          config.credentials.platform !== "microsoft-teams" ||
          !adapter
        )
          return new Response(null, { status: 404 });
        try {
          if (request.method !== "POST") return new Response(null, { status: 405 });
          const callbackSignal = AbortSignal.any([signal, request.signal]);
          callbackSignal.throwIfAborted();
          // Authenticate the native Microsoft token BEFORE parsing the body or
          // allowing the SDK to resolve members or send credentialed requests.
          const verified = await verifyTeams(
            request.headers.get("authorization"),
            config.credentials.appId,
          );
          callbackSignal.throwIfAborted();
          const body = await readPlatformText(new Response(request.body), callbackSignal);
          callbackSignal.throwIfAborted();
          if (Buffer.byteLength(body) > 65_536) return new Response(null, { status: 413 });
          const activity = record(JSON.parse(body));
          const tenant = record(record(activity.channelData).tenant);
          if (
            tenant.id !== config.credentials.tenantId ||
            activity.channelId !== "msteams" ||
            typeof activity.serviceUrl !== "string" ||
            trustedTeamsServiceUrl(activity.serviceUrl) !== verified.serviceUrl
          )
            return new Response(null, { status: 403 });
          // Retain the SDK's default native JWT verification as well. Never set
          // webhookVerifier, which disables that native check in the adapter.
          callbackSignal.throwIfAborted();
          return adapter.handleWebhook(
            new Request(request.url, {
              method: "POST",
              headers: request.headers,
              body,
              signal: callbackSignal,
            }),
            { propagateHandlerErrors: true },
          );
        } catch {
          return new Response(null, { status: 401 });
        }
      },
    };
  };
}

export function splitReply(text: string): string[] {
  const parts: string[] = [];
  let part = "";
  for (const character of text) {
    if (part.length + character.length > 1_500) {
      parts.push(part);
      part = "";
    }
    part += character;
  }
  if (part) parts.push(part);
  return parts.length
    ? parts
    : ["Amble completed the request. Open the conversation in Amble to inspect the result."];
}
