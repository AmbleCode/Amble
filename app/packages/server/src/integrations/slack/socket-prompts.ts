import { WebSocket } from "ws";
import {
  CHANNEL_CODE_DIAGNOSTICS,
  approvalNotice,
  settledCardText,
  scopeForAction,
  type ChannelPromptInbox,
  type ChannelPromptSurface,
} from "../../features/chat-agents/channel-prompts/index.js";

/**
 * Slack one-time-code modal and approval buttons over Socket Mode, run on the host with the
 * owner's own Slack app (their bot token xoxb- and app-level token xapp-). Nothing passes
 * through Amble's hosted broker, so the code never leaves the owner's machine and Slack.
 *
 */
const MODAL_NOTICES: Partial<Record<string, string>> = {
  accepted: "Thanks. The code was used.",
  invalid_code: "That does not look like a code. Press the button again to retry.",
  failed: "I could not use that code on the page.",
  wrong_author: "This prompt is not yours.",
};
export const SLACK_CODE_ACTION = "amble_code";
export const SLACK_APPROVE_ACTION = "amble_ok";
export const SLACK_APPROVE_SESSION_ACTION = "amble_ok_s";
export const SLACK_APPROVE_ALWAYS_ACTION = "amble_ok_a";
export const SLACK_DENY_ACTION = "amble_no";
export const SLACK_CODE_CALLBACK = "amble_code_modal";
const SLACK_API = "https://slack.com/api";
export const SLACK_STALE_NOTICE =
  "That request has ended, or it is from before Amble restarted. Nothing was used. Ask the agent again if you still need it.";
const RECONNECT_MS = 5_000;
const MAX_RECONNECT_MS = 60_000;
/** After a Slack `disconnect` frame the link is replaced at once; this is only a small yield. */
const REFRESH_RECONNECT_MS = 250;
const HEARTBEAT_MS = 30_000;
/** The first frame (`hello`) must arrive soon after connecting, or the pre-opened link is dead. */
const HELLO_TIMEOUT_MS = 30_000;
const SEEN_ENVELOPES = 512;
const MAX_CODE_LENGTH = 32;

export interface SlackSocketWebSocket {
  on(event: "message", listener: (data: { toString(): string }) => void): unknown;
  on(event: "close" | "error" | "ping" | "pong", listener: () => void): unknown;
  send(data: string): void;
  /** Optional liveness probe; the `ws` client provides it. */
  ping?(): void;
  close(): void;
}

export interface SlackSocketPromptsOptions {
  botToken: string;
  appToken: string;
  /** The only Slack user who may answer. Checked before any payload field is parsed. */
  ownerUserId: string;
  allowedChannelIds: readonly string[];
  prompts: ChannelPromptInbox;
  fetch?: typeof fetch;
  connect?: (url: string) => SlackSocketWebSocket;
  onDiagnostic?: (code: string) => void;
  /** Base reconnect delay; doubles per failed attempt up to a minute, with jitter. */
  reconnectMs?: number;
  /** Liveness check period. A link silent for three periods (or the hello timeout) is replaced. */
  heartbeatMs?: number;
  helloTimeoutMs?: number;
  /** The Slack workspace of the connection. An interaction from another workspace is refused. */
  teamId?: string;
  random?: () => number;
  /** Test seam for the wait before the one retry of a rate-limited call. */
  sleep?: (milliseconds: number) => Promise<void>;
}

type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === "object" ? (value as Json) : {});
const str = (value: unknown): string => (typeof value === "string" ? value : "");

export class SlackSocketPrompts {
  private socket: SlackSocketWebSocket | undefined;
  private stopped = true;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private attempts = 0;
  private nextDelay: number | undefined;
  private readonly seen = new Set<string>();
  private readonly request: typeof fetch;

  constructor(private readonly options: SlackSocketPromptsOptions) {
    this.request = options.fetch ?? fetch;
  }

  private report(code: string): void {
    try {
      this.options.onDiagnostic?.(code);
    } catch {
      // A diagnostic sink must never break the socket.
    }
  }

  /** Opens the socket. Rejects with a fixed code only. */
  async start(): Promise<void> {
    this.stopped = false;
    await this.open();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.stopHeartbeat();
    const socket = this.socket;
    this.socket = undefined;
    try {
      socket?.close();
    } catch {
      // Already closed.
    }
  }

  private async api(method: string, token: string, body: Json): Promise<Json> {
    const send = () =>
      this.request(`${SLACK_API}/${method}`, {
        method: "POST",
        redirect: "error",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json; charset=utf-8",
        },
        body: JSON.stringify(body),
      });
    let response = await send();
    // Back off and retry a rate-limited Slack call. One retry after `Retry-After`
    // (capped at ten seconds) is enough to keep an approval card or its settle edit from being lost
    // to a burst; a second refusal is a failure like any other.
    if (response.status === 429) {
      const seconds = Number(response.headers.get("retry-after"));
      const wait = Math.min(Math.max(Number.isFinite(seconds) ? seconds : 1, 0), 10) * 1_000;
      await (this.options.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms))))(wait);
      response = await send();
    }
    const result = obj(await response.json().catch(() => ({})));
    if (!response.ok || result.ok !== true)
      throw new Error(CHANNEL_CODE_DIAGNOSTICS.platformFailed);
    return result;
  }

  private async open(): Promise<void> {
    let url: string;
    try {
      url = str((await this.api("apps.connections.open", this.options.appToken, {})).url);
      if (!url.startsWith("wss://")) throw new Error(CHANNEL_CODE_DIAGNOSTICS.platformFailed);
    } catch {
      this.report(CHANNEL_CODE_DIAGNOSTICS.platformFailed);
      this.scheduleReconnect();
      throw new Error(CHANNEL_CODE_DIAGNOSTICS.platformFailed);
    }
    const socket = (this.options.connect ?? ((u) => new WebSocket(u) as SlackSocketWebSocket))(url);
    this.socket = socket;
    const watch = { lastSeen: Date.now(), greeted: false };
    const touch = () => {
      watch.lastSeen = Date.now();
    };
    socket.on("message", (data) => {
      touch();
      void this.onFrame(socket, data.toString(), watch).catch(() =>
        this.report(CHANNEL_CODE_DIAGNOSTICS.platformFailed),
      );
    });
    socket.on("ping", touch);
    socket.on("pong", touch);
    const lost = () => this.drop(socket);
    socket.on("close", lost);
    socket.on("error", lost);
    this.startHeartbeat(socket, watch);
  }

  /** Forget a link that closed, errored or went silent, and schedule its replacement. */
  private drop(socket: SlackSocketWebSocket): void {
    if (this.socket !== socket) return;
    this.socket = undefined;
    this.stopHeartbeat();
    try {
      socket.close();
    } catch {
      // Already closed.
    }
    this.scheduleReconnect();
  }

  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private stopHeartbeat(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = undefined;
  }
  /**
   * A half-open link can look connected forever. Slack pings idle links, so silence beyond three
   * periods (or no hello at all) means the link is dead and is replaced.
   */
  private startHeartbeat(
    socket: SlackSocketWebSocket,
    watch: { lastSeen: number; greeted: boolean },
  ): void {
    this.stopHeartbeat();
    const period = this.options.heartbeatMs ?? HEARTBEAT_MS;
    const limit = () =>
      watch.greeted ? period * 3 : (this.options.helloTimeoutMs ?? HELLO_TIMEOUT_MS);
    this.heartbeat = setInterval(() => {
      if (this.socket !== socket) return;
      if (Date.now() - watch.lastSeen > limit()) {
        this.report(CHANNEL_CODE_DIAGNOSTICS.platformFailed);
        this.drop(socket);
        return;
      }
      try {
        socket.ping?.();
      } catch {
        this.drop(socket);
      }
    }, period);
    this.heartbeat.unref?.();
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.timer) return;
    const base = this.options.reconnectMs ?? RECONNECT_MS;
    // Exponential backoff with jitter so a Slack outage is not hammered; a refresh request from
    // Slack reconnects at once.
    const jitter = 0.8 + (this.options.random ?? Math.random)() * 0.4;
    const delay =
      this.nextDelay ?? Math.round(Math.min(base * 2 ** this.attempts, MAX_RECONNECT_MS) * jitter);
    this.nextDelay = undefined;
    this.attempts += 1;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (!this.stopped) void this.open().catch(() => undefined);
    }, delay);
    this.timer.unref?.();
  }

  private ack(socket: SlackSocketWebSocket, envelopeId: string, payload?: Json): void {
    socket.send(JSON.stringify({ envelope_id: envelopeId, ...(payload ? { payload } : {}) }));
  }

  private async onFrame(
    socket: SlackSocketWebSocket,
    raw: string,
    watch: { lastSeen: number; greeted: boolean },
  ): Promise<void> {
    let frame: Json;
    try {
      frame = obj(JSON.parse(raw));
    } catch {
      return;
    }
    const type = str(frame.type);
    if (type === "hello") {
      watch.greeted = true;
      this.attempts = 0;
      return;
    }
    if (type === "disconnect") {
      // Slack asks for a fresh link (refresh_requested or warning): replace it without delay.
      this.nextDelay = REFRESH_RECONNECT_MS;
      this.attempts = 0;
      this.drop(socket);
      return;
    }
    const envelopeId = str(frame.envelope_id);
    if (!envelopeId) return;
    // Every envelope is acknowledged or Slack redelivers it. Redelivered ones (after a reconnect)
    // are acknowledged and not handled twice. Nothing but interactions is read at all.
    if (this.seen.has(envelopeId)) {
      this.ack(socket, envelopeId);
      return;
    }
    this.seen.add(envelopeId);
    if (this.seen.size > SEEN_ENVELOPES) this.seen.delete(this.seen.values().next().value!);
    if (type !== "interactive") {
      this.ack(socket, envelopeId);
      return;
    }
    const payload = obj(frame.payload);
    // Authorise before parse: only the user id is read until it matches the owner. Anyone else
    // gets an empty ack and the payload is dropped without being inspected further.
    if (str(obj(payload.user).id) !== this.options.ownerUserId) {
      this.ack(socket, envelopeId);
      this.report(CHANNEL_CODE_DIAGNOSTICS.senderNotAllowed);
      return;
    }
    const team = str(obj(payload.team).id) || str(obj(payload.user).team_id);
    if (this.options.teamId && team && team !== this.options.teamId) {
      this.ack(socket, envelopeId);
      this.report(CHANNEL_CODE_DIAGNOSTICS.senderNotAllowed);
      return;
    }
    const kind = str(payload.type);
    if (kind === "block_actions") {
      this.ack(socket, envelopeId);
      await this.onAction(payload);
    } else if (kind === "view_submission") {
      await this.onSubmit(socket, envelopeId, payload);
    } else this.ack(socket, envelopeId);
  }

  private async onAction(payload: Json): Promise<void> {
    const userId = this.options.ownerUserId;
    const channelId = str(obj(payload.channel).id);
    if (!this.options.allowedChannelIds.includes(channelId)) {
      this.report(CHANNEL_CODE_DIAGNOSTICS.senderNotAllowed);
      return;
    }
    const action = obj(Array.isArray(payload.actions) ? payload.actions[0] : undefined);
    const actionId = str(action.action_id);
    const token = str(action.value);
    const threadTs = str(obj(payload.message).thread_ts) || str(obj(payload.message).ts);
    const say = (text: string) =>
      this.api("chat.postEphemeral", this.options.botToken, {
        channel: channelId,
        user: userId,
        text,
        ...(threadTs ? { thread_ts: threadTs } : {}),
      }).then(
        () => undefined,
        () => this.report(CHANNEL_CODE_DIAGNOSTICS.platformFailed),
      );
    const prompts = this.options.prompts;
    if (actionId === SLACK_CODE_ACTION) {
      if (!prompts.isLive(token)) {
        this.report(CHANNEL_CODE_DIAGNOSTICS.requestEnded);
        await say(SLACK_STALE_NOTICE);
        return;
      }
      if (prompts.liveCodeTokenFor({ platform: "slack", channelId, userId }) !== token) {
        this.report(CHANNEL_CODE_DIAGNOSTICS.authorMismatch);
        await say("This prompt is not yours.");
        return;
      }
      await this.api("views.open", this.options.botToken, {
        trigger_id: str(payload.trigger_id),
        view: {
          type: "modal",
          callback_id: SLACK_CODE_CALLBACK,
          private_metadata: token,
          title: { type: "plain_text", text: "One-time code" },
          submit: { type: "plain_text", text: "Submit" },
          close: { type: "plain_text", text: "Cancel" },
          blocks: [
            {
              type: "input",
              block_id: "code_block",
              label: { type: "plain_text", text: "Code" },
              element: { type: "plain_text_input", action_id: "code", max_length: 32 },
            },
          ],
        },
      }).catch(() => this.report(CHANNEL_CODE_DIAGNOSTICS.platformFailed));
      return;
    }
    const approveScope = scopeForAction(actionId, {
      once: SLACK_APPROVE_ACTION,
      session: SLACK_APPROVE_SESSION_ACTION,
      always: SLACK_APPROVE_ALWAYS_ACTION,
    });
    if (approveScope || actionId === SLACK_DENY_ACTION) {
      const outcome = prompts.decide({
        token,
        platform: "slack",
        userId,
        approve: approveScope !== undefined,
        ...(approveScope ? { scope: approveScope } : {}),
      });
      let notice = SLACK_STALE_NOTICE;
      if (outcome === "accepted") notice = approvalNotice(approveScope);
      else if (outcome === "wrong_author") notice = "This request is not yours.";
      await say(notice);
    }
  }

  private async onSubmit(
    socket: SlackSocketWebSocket,
    envelopeId: string,
    payload: Json,
  ): Promise<void> {
    const view = obj(payload.view);
    if (str(view.callback_id) !== SLACK_CODE_CALLBACK) {
      this.ack(socket, envelopeId);
      return;
    }
    const token = str(view.private_metadata);
    const code = str(obj(obj(obj(obj(view.state).values).code_block).code).value).trim();
    // Answer a stale prompt or a malformed code inside the open form (still within Slack's three
    // second window) so the owner can retry; only a well-formed answer closes it.
    const refuse = (text: string) =>
      this.ack(socket, envelopeId, { response_action: "errors", errors: { code_block: text } });
    if (!this.options.prompts.isLive(token)) {
      this.report(CHANNEL_CODE_DIAGNOSTICS.requestEnded);
      refuse(SLACK_STALE_NOTICE);
      return;
    }
    // eslint-disable-next-line no-control-regex -- control characters are never part of a code.
    if (!code || code.length > MAX_CODE_LENGTH || /[\u0000-\u001f\u007f]/u.test(code)) {
      this.report(CHANNEL_CODE_DIAGNOSTICS.inputRejected);
      refuse("That does not look like a code. Check it and try again.");
      return;
    }
    // Close the modal now: filling a page can outlast Slack's three second ack window.
    this.ack(socket, envelopeId, { response_action: "clear" });
    let text = SLACK_STALE_NOTICE;
    try {
      const outcome = await this.options.prompts.submitCode({
        token,
        platform: "slack",
        userId: this.options.ownerUserId,
        code,
      });
      text = MODAL_NOTICES[outcome] ?? SLACK_STALE_NOTICE;
    } catch {
      this.report(CHANNEL_CODE_DIAGNOSTICS.fillFailed);
      text = "I could not use that code.";
    }
    // The modal carries no channel; the owner's own DM with the app is the private place.
    await this.api("chat.postMessage", this.options.botToken, {
      channel: this.options.ownerUserId,
      text,
    }).catch(() => this.report(CHANNEL_CODE_DIAGNOSTICS.platformFailed));
  }

  /** Surface for one chat turn in `channelId` (and optionally a thread). */
  createSurface(target: { channelId: string; threadTs?: string }): ChannelPromptSurface {
    const sent = new Map<string, string>();
    const post = async (token: string, text: string, blocks: unknown[]) => {
      const result = await this.api("chat.postMessage", this.options.botToken, {
        channel: target.channelId,
        ...(target.threadTs ? { thread_ts: target.threadTs } : {}),
        text,
        blocks,
      });
      sent.set(token, str(result.ts));
    };
    const section = (text: string) => ({ type: "section", text: { type: "mrkdwn", text } });
    const button = (id: string, text: string, token: string, style?: string) => ({
      type: "button",
      action_id: id,
      value: token,
      text: { type: "plain_text", text },
      ...(style ? { style } : {}),
    });
    return {
      capabilities: { code: true, approval: true },
      sendText: async (value) => {
        await this.api("chat.postMessage", this.options.botToken, {
          channel: target.channelId,
          ...(target.threadTs ? { thread_ts: target.threadTs } : {}),
          // Literal text: Slack markup would swallow characters of the command being approved.
          text: value
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll("@", "@\u200b"),
          mrkdwn: false,
          unfurl_links: false,
        });
      },
      sendCodePrompt: ({ token, label }) =>
        post(token, "One-time code needed", [
          section(
            `*One-time code needed*\n${label}\nOnly you can answer. The code goes into a private form, not the chat, and the agent never sees it.`,
          ),
          { type: "actions", elements: [button(SLACK_CODE_ACTION, "Enter code", token)] },
        ]),
      sendApprovalPrompt: ({ token, title, detail, scopes, denyOnly }) =>
        post(token, title, [
          section(`*${title}*`),
          {
            type: "section",
            text: {
              type: "plain_text",
              text: detail || "The agent is asking to continue.",
              emoji: false,
            },
          },
          {
            type: "actions",
            elements: [
              ...(denyOnly ? [] : [button(SLACK_APPROVE_ACTION, "Approve once", token, "primary")]),
              ...(!denyOnly && scopes.includes("session")
                ? [button(SLACK_APPROVE_SESSION_ACTION, "Approve for session", token)]
                : []),
              ...(!denyOnly && scopes.includes("always")
                ? [button(SLACK_APPROVE_ALWAYS_ACTION, "Always approve", token)]
                : []),
              button(SLACK_DENY_ACTION, "Deny", token, "danger"),
            ],
          },
        ]),
      withdraw: async (token, _reason, outcome) => {
        const ts = sent.get(token);
        sent.delete(token);
        if (!ts) return;
        // Rewrite the card into one settled line with no buttons; delete it only if it cannot be updated.
        if (outcome) {
          const line = settledCardText(outcome.kind, outcome.status);
          const updated = await this.api("chat.update", this.options.botToken, {
            channel: target.channelId,
            ts,
            text: line,
            blocks: [section(line)],
          }).then(
            () => true,
            () => false,
          );
          if (updated) return;
        }
        await this.api("chat.delete", this.options.botToken, { channel: target.channelId, ts });
      },
    };
  }
}
