import { randomBytes } from "node:crypto";
import { CHANNEL_CODE_DIAGNOSTICS as DIAG } from "./codes.js";
import { approvedStatusFor } from "./permission-scopes.js";
import type {
  ApprovalPromptStatus,
  ApprovalScope,
  ChannelPromptInbox,
  ChannelPromptPlatform,
  ChannelPromptRequester,
  ChannelPromptTurn,
  CodePromptStatus,
  SubmitOutcome,
  WithdrawReason,
} from "./types.js";

export const PROMPT_TTL_MS = 5 * 60_000;
export const MAX_LIVE_PROMPTS = 200;
/** Approval detail past this needs its own messages; the card itself shows this much. */
export const APPROVAL_DETAIL_LIMIT = 600;
/**
 * The most approval detail shown across separate messages (8 parts of 1,500 characters). A longer
 * request still offers Approve, after a warning that part is not shown and a pointer to Amble
 * (owner decision, 2026-11-25). The bound keeps one prompt from turning into an unbounded send.
 */
export const APPROVAL_DETAIL_MAX = 12_000;
export const APPROVAL_DETAIL_PART = 1_500;
/** The wait loop wakes this often so a stop or ended turn is honoured within a second. */
export const WAIT_SLICE_MS = 1_000;
const MAX_CODE_LENGTH = 32;

export interface BrokerOptions {
  clock?: {
    now(): number;
    setInterval: typeof setInterval;
    clearInterval: typeof clearInterval;
  };
  ttlMs?: number;
  /** Receives a fixed code for every failure path. Never the code, a token or a user id. */
  onDiagnostic?: (code: string) => void;
}

type Settle = (status: string) => void;

interface LivePrompt {
  token: string;
  kind: "code" | "approval";
  turn: ChannelPromptTurn;
  expiresAt: number;
  /** An answer has been claimed; later answers see `ended`. */
  settled: boolean;
  /** The waiting promise has resolved. */
  done: boolean;
  settle: Settle;
  scopes?: readonly ApprovalScope[];
  denyOnly?: boolean;
  stillPending?: () => boolean;
  consume?: (code: string) => Promise<boolean>;
}

const ANSWERED = new Set([
  "submitted",
  "approved",
  "approved_session",
  "approved_always",
  "denied",
]);
function withdrawReason(status: string): WithdrawReason {
  if (ANSWERED.has(status)) return "answered";
  return status === "expired" || status === "cancelled" ? status : "ended";
}

function normalizeCode(raw: string): string | null {
  const code = raw.trim();
  if (!code || code.length > MAX_CODE_LENGTH) return null;
  // eslint-disable-next-line no-control-regex -- control characters are never part of a code.
  if (/[\u0000-\u001f\u007f]/u.test(code)) return null;
  return code;
}

/**
 * Split an approval request for display in order. Every part is at most `APPROVAL_DETAIL_PART`; the
 * total is capped at `APPROVAL_DETAIL_MAX`. `omitted` says how many characters were not shown, so the
 * warning can be explicit.
 */
export function approvalDetailParts(detail: string): {
  parts: string[];
  omitted: number;
} {
  const shown = detail.slice(0, APPROVAL_DETAIL_MAX);
  const parts: string[] = [];
  let rest = shown;
  while (rest.length > 0) {
    if (rest.length <= APPROVAL_DETAIL_PART) {
      parts.push(rest);
      break;
    }
    const window = rest.slice(0, APPROVAL_DETAIL_PART);
    const newline = window.lastIndexOf("\n");
    const space = window.lastIndexOf(" ");
    const cut =
      newline > APPROVAL_DETAIL_PART / 2 ? newline + 1 : space > 0 ? space + 1 : window.length;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  return { parts: parts.filter(Boolean), omitted: detail.length - shown.length };
}
/** Explicit warning sent after the bounded parts; the same wording appears on the card. */
export const APPROVAL_DETAIL_OMITTED_WARNING =
  "Part of this request is not shown here. Read the full request in Amble before approving.";
/** Ends the card of a request that can only be denied from chat. */
export const APPROVAL_IN_AMBLE_NOTE = "This can't be approved from here. Open Amble to approve it.";
function denyOnlyDetail(detail: string): string {
  const note = `\n\n${APPROVAL_IN_AMBLE_NOTE}`;
  return `${detail.slice(0, APPROVAL_DETAIL_LIMIT - note.length)}${note}`;
}
export function cardDetailFor(detail: string, omitted: number): string {
  if (omitted <= 0) return detail.slice(0, APPROVAL_DETAIL_LIMIT);
  const warning = `\n\n${APPROVAL_DETAIL_OMITTED_WARNING}`;
  return `${detail.slice(0, APPROVAL_DETAIL_LIMIT - warning.length)}${warning}`;
}

/**
 * Platform-neutral broker for private one-time-code prompts and chat approval cards.
 *
 * - A prompt exists only inside an active, author-bound chat turn. Tokens are opaque, random,
 *   bound to that author, expire, and live only in memory, so a card from before a restart
 *   answers nothing.
 * - Settlement is single: the first valid answer, expiry, stop or turn end wins; everything
 *   after it sees `ended`.
 * - A code goes to the caller's `consume` and is never returned, logged or stored here.
 */
export class ChannelPromptBroker implements ChannelPromptInbox, ChannelPromptRequester {
  private readonly turns = new Map<string, ChannelPromptTurn>();
  private readonly live = new Map<string, LivePrompt>();
  private readonly byAgent = new Map<string, string>();

  private readonly clock: NonNullable<BrokerOptions["clock"]>;
  private readonly ttlMs: number;
  private readonly onDiagnostic: ((code: string) => void) | undefined;

  constructor(options: BrokerOptions = {}) {
    this.clock = options.clock ?? { now: Date.now, setInterval, clearInterval };
    this.ttlMs = options.ttlMs ?? PROMPT_TTL_MS;
    this.onDiagnostic = options.onDiagnostic;
  }

  private report(code: string): void {
    try {
      this.onDiagnostic?.(code);
    } catch {
      // A diagnostic sink must never change a prompt's outcome.
    }
  }

  /** Registers the author-bound turn. Returns a disposer; ending the turn cancels its prompt. */
  beginTurn(turn: ChannelPromptTurn): () => void {
    this.endAgent(turn.agentId);
    this.turns.set(turn.agentId, turn);
    return () => {
      if (this.turns.get(turn.agentId) === turn) this.endAgent(turn.agentId);
    };
  }

  /** Cancels everything for an agent (turn end, stop, disconnect, archive). */
  endAgent(agentId: string): void {
    const token = this.byAgent.get(agentId);
    if (token) this.live.get(token)?.settle("cancelled");
    this.turns.delete(agentId);
  }

  dispose(): void {
    for (const agentId of this.turns.keys()) this.endAgent(agentId);
  }

  chatCodeAvailable(agentId: string): boolean {
    return this.turns.get(agentId)?.surface.capabilities.code === true;
  }
  chatApprovalAvailable(agentId: string): boolean {
    return this.turns.get(agentId)?.surface.capabilities.approval === true;
  }

  requestCode(input: {
    agentId: string;
    label: string;
    consume: (code: string) => Promise<boolean>;
    signal?: AbortSignal;
  }): Promise<CodePromptStatus> {
    const turn = this.turns.get(input.agentId);
    if (!turn || !turn.surface.capabilities.code || !turn.surface.sendCodePrompt) {
      this.report(DIAG.promptUnavailable);
      return Promise.resolve("unavailable");
    }
    const send = turn.surface.sendCodePrompt.bind(turn.surface);
    return this.open<CodePromptStatus>(
      turn,
      "code",
      input.signal,
      (token) => send({ token, label: input.label.slice(0, 200), expiresInMs: this.ttlMs }),
      input.consume,
    );
  }

  requestApproval(input: {
    agentId: string;
    title: string;
    detail: string;
    signal?: AbortSignal;
    scopes?: readonly ApprovalScope[];
    stillPending?: () => boolean;
    denyOnly?: boolean;
  }): Promise<ApprovalPromptStatus> {
    const turn = this.turns.get(input.agentId);
    if (!turn || !turn.surface.capabilities.approval || !turn.surface.sendApprovalPrompt) {
      this.report(DIAG.promptUnavailable);
      return Promise.resolve("unavailable");
    }
    const send = turn.surface.sendApprovalPrompt.bind(turn.surface);
    const scopes: ApprovalScope[] = [
      "once",
      ...(["session", "always"] as const).filter((scope) => input.scopes?.includes(scope)),
    ];
    const display = approvalDetailParts(input.detail);
    const long = input.detail.length > APPROVAL_DETAIL_LIMIT;
    const hidden = input.denyOnly === true || turn.surface.showsWhole?.(input.detail) === false;
    return this.open<ApprovalPromptStatus>(
      turn,
      "approval",
      input.signal,
      async (token, control) => {
        if (long) {
          const sendText = turn.surface.sendText?.bind(turn.surface);
          if (!sendText) {
            // No plain-text channel: the card cannot show the whole request, so deny only.
            control.markDenyOnly();
            this.report(DIAG.approvalDetailFailed);
          } else {
            try {
              // In order, each part acknowledged before the next. Approve is offered only after
              // every part and any omitted-part warning was delivered.
              for (const part of display.parts) await sendText(part);
              if (display.omitted > 0) await sendText(APPROVAL_DETAIL_OMITTED_WARNING);
            } catch {
              control.markDenyOnly();
              this.report(DIAG.approvalDetailFailed);
            }
          }
        }
        const denyOnly = control.denyOnly;
        await send({
          token,
          title: input.title.slice(0, 200),
          detail: denyOnly
            ? denyOnlyDetail(input.detail)
            : cardDetailFor(input.detail, display.omitted),
          expiresInMs: this.ttlMs,
          scopes: denyOnly ? ["once"] : scopes,
          ...(denyOnly ? { denyOnly } : {}),
        });
      },
      undefined,
      {
        scopes,
        ...(hidden ? { denyOnly: true } : {}),
        ...(input.stillPending ? { stillPending: input.stillPending } : {}),
      },
    );
  }

  async submitCode(input: {
    token: string;
    platform: ChannelPromptPlatform;
    userId: string;
    code: string;
  }): Promise<SubmitOutcome> {
    const prompt = this.authorized(input.token, "code", input.platform, input.userId);
    if (typeof prompt === "string") return prompt;
    const code = normalizeCode(input.code);
    // A malformed answer does not spend the prompt; the author can answer again.
    if (!code) {
      this.report(DIAG.inputRejected);
      return "invalid_code";
    }
    // Settling first makes a duplicate submit see `ended` and never reach `consume` twice.
    prompt.settled = true;
    this.retire(prompt);
    let filled = false;
    try {
      filled = (await prompt.consume?.(code)) === true;
    } catch {
      // The message could quote the code; drop it.
    }
    if (!filled) this.report(DIAG.fillFailed);
    prompt.settle(filled ? "submitted" : "consume_failed");
    return filled ? "accepted" : "failed";
  }

  decide(input: {
    token: string;
    platform: ChannelPromptPlatform;
    userId: string;
    approve: boolean;
    scope?: ApprovalScope;
  }): SubmitOutcome {
    const prompt = this.authorized(
      input.token,
      "approval",
      input.platform,
      input.userId,
      input.approve,
    );
    if (typeof prompt === "string") return prompt;
    const scope = input.scope ?? "once";
    if (input.approve && (prompt.denyOnly || !prompt.scopes?.includes(scope))) {
      this.report(DIAG.requestEnded);
      return "scope_unavailable";
    }
    if (!input.approve) this.report(DIAG.approvalDenied);
    prompt.settle(input.approve ? approvedStatusFor(scope) : "denied");
    return "accepted";
  }

  liveCodeTokenFor(input: {
    platform: ChannelPromptPlatform;
    channelId: string;
    userId: string;
  }): string | undefined {
    for (const prompt of this.live.values()) {
      if (prompt.settled || prompt.kind !== "code") continue;
      const turn = prompt.turn;
      if (
        turn.platform === input.platform &&
        turn.channelId === input.channelId &&
        turn.userId === input.userId
      )
        return prompt.token;
    }
    return undefined;
  }

  isLive(token: string): boolean {
    const prompt = this.live.get(token);
    return !!prompt && !prompt.settled && prompt.expiresAt > this.clock.now();
  }

  private authorized(
    token: string,
    kind: "code" | "approval",
    platform: ChannelPromptPlatform,
    userId: string,
    approving = false,
  ): LivePrompt | SubmitOutcome {
    const prompt = this.live.get(token);
    if (!prompt || prompt.settled || prompt.kind !== kind) {
      this.report(DIAG.requestEnded);
      return "ended";
    }
    if (prompt.expiresAt <= this.clock.now()) {
      prompt.settle("expired");
      return "ended";
    }
    const turn = prompt.turn;
    // A bot never approves a request merely because its own message raised it.
    const asRequester = turn.userId === userId && !(approving && turn.requesterIsBot);
    const asApprover = kind === "approval" && !!turn.approverUserIds?.includes(userId);
    const mayAnswer = asRequester || asApprover;
    if (turn.platform !== platform || !mayAnswer) {
      this.report(DIAG.authorMismatch);
      return "wrong_author";
    }
    if (turn.authorStillAllowed && !turn.authorStillAllowed()) {
      this.report(DIAG.senderNotAllowed);
      return "not_allowed";
    }
    return prompt;
  }

  private reportBusy(): "busy" {
    this.report(DIAG.promptBusy);
    return "busy";
  }

  private retire(prompt: LivePrompt): void {
    this.live.delete(prompt.token);
    if (this.byAgent.get(prompt.turn.agentId) === prompt.token)
      this.byAgent.delete(prompt.turn.agentId);
  }

  private open<S extends string>(
    turn: ChannelPromptTurn,
    kind: "code" | "approval",
    signal: AbortSignal | undefined,
    send: (
      token: string,
      control: { markDenyOnly(): void; readonly denyOnly: boolean },
    ) => Promise<void>,
    consume?: (code: string) => Promise<boolean>,
    approval?: {
      scopes: readonly ApprovalScope[];
      denyOnly?: boolean;
      stillPending?: () => boolean;
    },
  ): Promise<S> {
    // One live prompt per turn, and a hard cap across the host.
    if (this.byAgent.has(turn.agentId) || this.live.size >= MAX_LIVE_PROMPTS)
      return Promise.resolve(this.reportBusy() as S);
    if (turn.signal?.aborted || signal?.aborted) return Promise.resolve("cancelled" as S);
    const token = randomBytes(16).toString("base64url");
    return new Promise<S>((resolve) => {
      let timer: ReturnType<typeof setInterval> | undefined;
      const prompt: LivePrompt = {
        token,
        kind,
        turn,
        expiresAt: this.clock.now() + this.ttlMs,
        settled: false,
        done: false,
        settle: (status) => {
          if (prompt.done) return;
          prompt.done = true;
          prompt.settled = true;
          if (timer) this.clock.clearInterval(timer);
          this.retire(prompt);
          if (status === "expired") this.report(DIAG.promptExpired);
          else if (status === "cancelled") this.report(DIAG.promptCancelled);
          else if (status === "send_failed") this.report(DIAG.promptSendFailed);
          const reason = withdrawReason(status);
          void Promise.resolve(turn.surface.withdraw?.(token, reason, { kind, status })).catch(
            () => undefined,
          );
          resolve(status as S);
        },
        ...(consume ? { consume } : {}),
        ...(approval ? { scopes: approval.scopes, denyOnly: approval.denyOnly === true } : {}),
        ...(approval?.stillPending ? { stillPending: approval.stillPending } : {}),
      };
      this.live.set(token, prompt);
      this.byAgent.set(turn.agentId, token);
      timer = this.clock.setInterval(() => {
        const stopped =
          turn.signal?.aborted || signal?.aborted || this.turns.get(turn.agentId) !== turn;
        if (stopped) prompt.settle("cancelled");
        else if (prompt.stillPending && !prompt.stillPending()) prompt.settle("unavailable");
        else if (prompt.expiresAt <= this.clock.now()) prompt.settle("expired");
      }, WAIT_SLICE_MS);
      send(token, {
        markDenyOnly() {
          prompt.denyOnly = true;
          prompt.scopes = ["once"];
        },
        get denyOnly() {
          return prompt.denyOnly === true;
        },
      }).catch(() => prompt.settle("send_failed"));
    });
  }
}
