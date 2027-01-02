/** Platform-neutral contracts for private one-time-code prompts and chat approval cards. */

export type ChannelPromptPlatform =
  | "discord"
  | "telegram"
  | "slack"
  | "matrix"
  | "mattermost"
  | "google-chat"
  | "whatsapp-cloud"
  | "email"
  | "sms"
  | "imessage"
  | "line"
  | "webex"
  | "zulip"
  | "rocketchat"
  | "feishu"
  | "dingtalk"
  | "wecom"
  | "qq"
  | "irc";

/** How far an approval reaches: this request only, the rest of the session, or from now on. */
export type ApprovalScope = "once" | "session" | "always";

/** What one adapter can really do on this connection. Absent means not offered. */
export interface ChannelPromptCapabilities {
  code: boolean;
  approval: boolean;
}

export interface CodePromptRequest {
  token: string;
  label: string;
  expiresInMs: number;
}
export interface ApprovalPromptRequest {
  token: string;
  title: string;
  detail: string;
  expiresInMs: number;
  /** Always includes `once`. `session` and `always` appear only when the provider offered them. */
  scopes: readonly ApprovalScope[];
  /**
   * The full request could not be shown before the card (a detail send failed, or the platform has
   * no plain-text sender), so the card offers Deny only. The broker also refuses an approve answer.
   */
  denyOnly?: boolean;
}
export type WithdrawReason = "answered" | "cancelled" | "expired" | "ended";

/** How the prompt ended, so an adapter can rewrite the card into a settled line instead of deleting it. */
export interface WithdrawOutcome {
  kind: "code" | "approval";
  status: string;
}

/**
 * How a platform adapter shows a prompt to the turn's author. It owns presentation only: it
 * never decides who may answer (the broker binds the token to the author) and it never records
 * what was typed.
 */
export interface ChannelPromptSurface {
  readonly capabilities: ChannelPromptCapabilities;
  sendCodePrompt?(request: CodePromptRequest): Promise<void>;
  sendApprovalPrompt?(request: ApprovalPromptRequest): Promise<void>;
  /**
   * Sends one already-bounded approval-detail part as an ordinary message, in order, with mentions
   * defused. A platform that cannot send plain text omits it and its card stays deny-only when the
   * request does not fit.
   */
  sendText?(text: string): Promise<void>;
  /**
   * False when the platform would drop part of this text on the way out, so the request can only be
   * denied there. A platform that sends text as written omits it.
   */
  showsWhole?(detail: string): boolean;
  /**
   * Best effort: settle the card. Prefer rewriting it into one resolved line without controls
   * (`settledCardText`); delete it only when it cannot be edited. Failures are swallowed by the broker.
   */
  withdraw?(token: string, reason: WithdrawReason, outcome?: WithdrawOutcome): Promise<void>;
}

export interface ChannelPromptTurn {
  agentId: string;
  platform: ChannelPromptPlatform;
  /** Platform user id of the person who sent the message that started this turn. */
  userId: string;
  channelId: string;
  surface: ChannelPromptSurface;
  /** Aborts on stop, disconnect or revocation. Pending prompts settle as cancelled. */
  signal?: AbortSignal;
  /** Re-checked at answer time so a removed allowlist entry stops answering at once. */
  authorStillAllowed?: () => boolean;
  /**
   * Other approved senders who may answer this turn's approval cards. The requester may too,
   * unless it is a marked bot. Each must also pass the adapter's own allow-list before the
   * broker sees the answer.
   */
  approverUserIds?: readonly string[];
  /**
   * The message came from a sender the owner marked as a bot. It may deny its own request but
   * approves it only when it is also a listed approver (approvers only).
   */
  requesterIsBot?: boolean;
}

export type CodePromptStatus =
  | "submitted"
  | "consume_failed"
  | "cancelled"
  | "expired"
  | "unavailable"
  | "busy"
  | "send_failed";
export type ApprovalPromptStatus =
  | "approved"
  | "approved_session"
  | "approved_always"
  | "denied"
  | "cancelled"
  | "expired"
  | "unavailable"
  | "busy"
  | "send_failed";

export type SubmitOutcome =
  | "accepted"
  /** No such live prompt: ended, expired, already answered, or from before a restart. */
  | "ended"
  | "wrong_author"
  | "not_allowed"
  | "invalid_code"
  /** The card offered no such scope (a stale or forged button). */
  | "scope_unavailable"
  | "failed";

export interface ChannelPromptInbox {
  submitCode(input: {
    token: string;
    platform: ChannelPromptPlatform;
    userId: string;
    code: string;
  }): Promise<SubmitOutcome>;
  decide(input: {
    token: string;
    platform: ChannelPromptPlatform;
    userId: string;
    approve: boolean;
    /** Defaults to `once`. Ignored for a denial. */
    scope?: ApprovalScope;
  }): SubmitOutcome;
  /** The live code prompt waiting on this author in this channel, if any. */
  liveCodeTokenFor(input: {
    platform: ChannelPromptPlatform;
    channelId: string;
    userId: string;
  }): string | undefined;
  isLive(token: string): boolean;
}

/** What the agent-side tools use. The code goes to `consume` and is never returned. */
export interface ChannelPromptRequester {
  chatCodeAvailable(agentId: string): boolean;
  requestCode(input: {
    agentId: string;
    label: string;
    consume: (code: string) => Promise<boolean>;
    signal?: AbortSignal;
  }): Promise<CodePromptStatus>;
  chatApprovalAvailable(agentId: string): boolean;
  requestApproval(input: {
    agentId: string;
    title: string;
    detail: string;
    /** The detail leaves something out, so this request can only be denied from chat. */
    denyOnly?: boolean;
    signal?: AbortSignal;
    /** Scopes the provider supports for this request. `once` is always offered unless the card is deny-only. */
    scopes?: readonly ApprovalScope[];
    /** Polled with the wait loop: when false the request was settled elsewhere and the card is withdrawn. */
    stillPending?: () => boolean;
  }): Promise<ApprovalPromptStatus>;
}
