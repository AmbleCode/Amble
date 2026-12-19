import { randomUUID } from "node:crypto";
import type { BrowserToolsBroker } from "../../../server/browser-tools/broker.js";
import type { ChannelPromptRequester } from "../../chat-agents/channel-prompts/index.js";
import {
  fillCode,
  fillLogin,
  type FillContext,
  type FillFailure,
  type FillOutcome,
} from "./fill.js";
import { canonicalOrigin } from "./origin.js";
import type { SiteLoginStore } from "./store.js";
import { generateTotp, normalizeTotpInput } from "./totp.js";

export const REQUEST_TTL_MS = 5 * 60_000;
export const REMEMBER_TTL_MS = 2 * 60_000;
/** The "remember this sign-in?" prompt reuses the request id with this suffix. */
export const SITE_LOGIN_REMEMBER_SUFFIX = ":remember";
/**
 * How long an issued id stays recognizable after it settles. A duplicate or late answer must be
 * treated as a site prompt, never forwarded to the provider session or echoed with its input.
 */
const KNOWN_REQUEST_TTL_MS = 15 * 60_000;
const MAX_KNOWN_REQUESTS = 1024;

/** Everything a client sees. Never carries a secret. */
export type SiteLoginEvent =
  | {
      type: "requested";
      requestId: string;
      agentId: string;
      origin: string;
      reason?: string;
      /** Absent means a username and password sign-in. */
      kind?: "login" | "code";
    }
  | {
      /** A password manager has a login; nothing is filled until the person says yes. */
      type: "approval_requested";
      requestId: string;
      agentId: string;
      origin: string;
      manager: "1password" | "bitwarden";
      itemName: string;
      reason?: string;
    }
  | {
      type: "approval_resolved";
      requestId: string;
      agentId: string;
      origin: string;
      state: ApprovalAnswer;
    }
  | {
      type: "resolved";
      requestId: string;
      agentId: string;
      origin: string;
      state: "signed_in" | "code_entered" | "failed" | "cancelled" | "expired" | "page";
      failure?: FillFailure;
      /** Offer "remember for future runs". Only set after a successful sign-in. */
      canRemember?: boolean;
    };

type ApprovalAnswer = "approved" | "declined" | "expired" | "cancelled";

export type SiteLoginResult =
  | {
      status: "signed_in";
      origin: string;
      source: "saved" | "user" | "password_manager";
      /** Present when Amble filled the form: whether the username box was filled and read back. */
      identifierFilled?: boolean;
    }
  | { status: "user_signing_in_on_page"; origin: string }
  | { status: "code_entered"; origin: string; via: "chat" | "app" | "saved" }
  | { status: "cancelled" | "expired"; origin: string }
  | { status: "failed"; origin: string; reason: FillFailure };

export interface SiteLoginPorts {
  broker: Pick<BrowserToolsBroker, "execute">;
  store: SiteLoginStore;
  emit(agentId: string, event: SiteLoginEvent): void;
  /** False when no attached client can render the card; the agent is told instead of waiting. */
  hasPromptSurface?(agentId: string): boolean;
  /**
   * A password manager the person unlocked on this host. It hands a login to `fill` and never
   * returns it, so it cannot reach the agent. Optional, and never throws.
   */
  loginSource?: {
    fillFor(
      origin: string,
      fill: (credentials: { username: string; password: string }) => Promise<boolean>,
      approve: (request: {
        manager: "1password" | "bitwarden";
        itemName: string;
      }) => Promise<boolean>,
    ): Promise<{ filled: boolean } | null>;
  };
  /** Author-bound chat turns that can take a one-time code privately. Optional. */
  chatPrompts?: Pick<ChannelPromptRequester, "chatCodeAvailable" | "requestCode">;
  settle?: () => Promise<void>;
  setTimer?: typeof setTimeout;
  /** Clock for saved authenticator codes; tests supply a fixed time. */
  now?: () => number;
}

interface Pending {
  kind: "login" | "code";
  agentId: string;
  origin: string;
  context: FillContext;
  resolve(result: SiteLoginResult): void;
  timer: ReturnType<typeof setTimeout>;
}
interface PendingApproval {
  agentId: string;
  origin: string;
  resolve(answer: ApprovalAnswer): void;
  timer: ReturnType<typeof setTimeout>;
}

interface RememberOffer {
  agentId: string;
  origin: string;
  username: string;
  password: string;
  timer: ReturnType<typeof setTimeout>;
}

export class SiteLogins {
  private readonly pending = new Map<string, Pending>();
  private readonly offers = new Map<string, RememberOffer>();
  private readonly approvals = new Map<string, PendingApproval>();
  private readonly issued = new Map<string, { agentId: string; expiresAt: number }>();
  constructor(private readonly ports: SiteLoginPorts) {}

  async request(input: {
    context: FillContext;
    url: string;
    reason?: string;
    ignoreSaved?: boolean;
  }): Promise<SiteLoginResult> {
    const origin = canonicalOrigin(input.url);
    if (!origin) return { status: "failed", origin: input.url, reason: "origin_mismatch" };
    const { agentId } = input.context;
    const saved = input.ignoreSaved ? null : this.ports.store.read(origin);
    if (saved) {
      const outcome = await this.fill(input.context, origin, saved.username, saved.password);
      if (outcome.ok)
        return {
          status: "signed_in",
          origin,
          source: "saved",
          identifierFilled: outcome.identifierFilled,
        };
      // A saved login that no longer fits falls through to asking the person again.
    }
    if (this.ports.hasPromptSurface && !this.ports.hasPromptSurface(agentId))
      return { status: "failed", origin, reason: "browser_unavailable" };
    if (!input.ignoreSaved && this.ports.loginSource) {
      const fromManager = await this.fillFromManager(input.context, origin, input.reason);
      if (fromManager) return fromManager;
    }
    const requestId = randomUUID();
    this.rememberIssued(agentId, requestId);
    const setTimer = this.ports.setTimer ?? setTimeout;
    return new Promise<SiteLoginResult>((resolve) => {
      const timer = setTimer(() => {
        if (!this.take(requestId)) return;
        this.ports.emit(agentId, {
          type: "resolved",
          requestId,
          agentId,
          origin,
          state: "expired",
        });
        resolve({ status: "expired", origin });
      }, REQUEST_TTL_MS);
      this.pending.set(requestId, {
        kind: "login",
        agentId,
        origin,
        context: input.context,
        resolve,
        timer,
      });
      this.ports.emit(agentId, {
        type: "requested",
        requestId,
        agentId,
        origin,
        ...(input.reason ? { reason: input.reason.slice(0, 200) } : {}),
      });
    });
  }

  /**
   * Offers a password manager's login to the person and fills it if they agree. Returns null
   * when there is none, they decline, or it does not fit the page, so the card is shown.
   */
  private async fillFromManager(
    context: FillContext,
    origin: string,
    reason: string | undefined,
  ): Promise<SiteLoginResult | null> {
    let answer: ApprovalAnswer | undefined;
    let identifierFilled: boolean | undefined;
    const fromManager = await this.ports.loginSource?.fillFor(
      origin,
      async (credentials) => {
        const outcome = await this.fill(
          context,
          origin,
          credentials.username,
          credentials.password,
        );
        if (outcome.ok) identifierFilled = outcome.identifierFilled;
        return outcome.ok;
      },
      async ({ manager, itemName }) => {
        answer = await this.askApproval({
          agentId: context.agentId,
          origin,
          manager,
          itemName,
          reason,
        });
        return answer === "approved";
      },
    );
    // Silence or a closed agent ends the request instead of raising a second card.
    if (answer === "expired" || answer === "cancelled") return { status: answer, origin };
    if (!fromManager?.filled) return null;
    return {
      status: "signed_in",
      origin,
      source: "password_manager",
      ...(identifierFilled === undefined ? {} : { identifierFilled }),
    };
  }

  private askApproval(input: {
    agentId: string;
    origin: string;
    manager: "1password" | "bitwarden";
    itemName: string;
    reason: string | undefined;
  }): Promise<ApprovalAnswer> {
    const { agentId, origin, manager } = input;
    const requestId = randomUUID();
    this.rememberIssued(agentId, requestId);
    const setTimer = this.ports.setTimer ?? setTimeout;
    const answered = new Promise<ApprovalAnswer>((resolve) => {
      const timer = setTimer(() => this.settleApproval(requestId, "expired"), REQUEST_TTL_MS);
      this.approvals.set(requestId, { agentId, origin, resolve, timer });
    });
    this.ports.emit(agentId, {
      type: "approval_requested",
      requestId,
      agentId,
      origin,
      manager,
      itemName: input.itemName.slice(0, 120),
      ...(input.reason ? { reason: input.reason.slice(0, 200) } : {}),
    });
    return answered;
  }

  private settleApproval(requestId: string, state: ApprovalAnswer): void {
    const entry = this.approvals.get(requestId);
    if (!entry) return;
    this.approvals.delete(requestId);
    clearTimeout(entry.timer);
    const { agentId, origin } = entry;
    this.ports.emit(agentId, { type: "approval_resolved", requestId, agentId, origin, state });
    entry.resolve(state);
  }

  /** True when this agent has a live "use this saved login?" question with this id. */
  isApprovalRequest(agentId: string, requestId: string): boolean {
    return this.approvals.get(requestId)?.agentId === agentId;
  }

  decideApproval(agentId: string, requestId: string, allow: boolean): void {
    if (!this.isApprovalRequest(agentId, requestId)) return;
    this.settleApproval(requestId, allow ? "approved" : "declined");
  }

  /** Fills from the card. Ignored unless `agentId` matches the agent the request was raised for. */
  async submit(input: {
    agentId: string;
    requestId: string;
    username: string;
    password: string;
  }): Promise<void> {
    const peeked = this.pending.get(input.requestId);
    if (!peeked || peeked.agentId !== input.agentId || peeked.kind !== "login") return;
    // Taking it first means a double submit cannot fill twice.
    const entry = this.take(input.requestId);
    if (!entry) return;
    const outcome = await this.fill(entry.context, entry.origin, input.username, input.password);
    const base = { requestId: input.requestId, agentId: entry.agentId, origin: entry.origin };
    if (outcome.ok) {
      const setTimer = this.ports.setTimer ?? setTimeout;
      this.offers.set(input.requestId, {
        agentId: entry.agentId,
        origin: entry.origin,
        username: input.username,
        password: input.password,
        timer: setTimer(() => this.offers.delete(input.requestId), REMEMBER_TTL_MS),
      });
      this.ports.emit(entry.agentId, {
        type: "resolved",
        ...base,
        state: "signed_in",
        canRemember: true,
      });
      entry.resolve({ status: "signed_in", origin: entry.origin, source: "user" });
      return;
    }
    this.ports.emit(entry.agentId, {
      type: "resolved",
      ...base,
      state: "failed",
      failure: outcome.reason,
    });
    entry.resolve({ status: "failed", origin: entry.origin, reason: outcome.reason });
  }

  /**
   * Asks for a one-time code for the site open in the tab. In an author-bound chat turn the
   * code is taken privately in chat; otherwise the local app card is used. Either way the code
   * goes straight to the page's own field and is never returned, logged or emitted.
   */
  async requestCode(input: {
    context: FillContext;
    url: string;
    reason?: string;
    ignoreSaved?: boolean;
  }): Promise<SiteLoginResult> {
    const origin = canonicalOrigin(input.url);
    if (!origin) return { status: "failed", origin: input.url, reason: "origin_mismatch" };
    const { agentId } = input.context;
    if (!input.ignoreSaved) {
      const saved = this.ports.store.read(origin);
      if (saved?.totpSecret) {
        const code = generateTotp(saved.totpSecret, (this.ports.now ?? Date.now)());
        if (code) {
          const outcome = await this.fillCodeSafely(input.context, origin, code);
          if (outcome.ok) return { status: "code_entered", origin, via: "saved" };
          return { status: "failed", origin, reason: outcome.reason };
        }
      }
    }
    const chat = this.ports.chatPrompts;
    if (chat?.chatCodeAvailable(agentId)) {
      const label = `Code for ${new URL(origin).host}${input.reason ? `: ${input.reason.slice(0, 120)}` : ""}`;
      const status = await chat.requestCode({
        agentId,
        label,
        consume: async (code) => (await this.fillCodeSafely(input.context, origin, code)).ok,
      });
      if (status === "submitted") return { status: "code_entered", origin, via: "chat" };
      if (status === "cancelled" || status === "expired") return { status, origin };
      return { status: "failed", origin, reason: "browser_unavailable" };
    }
    if (this.ports.hasPromptSurface && !this.ports.hasPromptSurface(agentId))
      return { status: "failed", origin, reason: "browser_unavailable" };
    const requestId = randomUUID();
    this.rememberIssued(agentId, requestId);
    const setTimer = this.ports.setTimer ?? setTimeout;
    return new Promise<SiteLoginResult>((resolve) => {
      const timer = setTimer(() => {
        if (!this.take(requestId)) return;
        this.ports.emit(agentId, {
          type: "resolved",
          requestId,
          agentId,
          origin,
          state: "expired",
        });
        resolve({ status: "expired", origin });
      }, REQUEST_TTL_MS);
      this.pending.set(requestId, {
        kind: "code",
        agentId,
        origin,
        context: input.context,
        resolve,
        timer,
      });
      this.ports.emit(agentId, {
        type: "requested",
        requestId,
        agentId,
        origin,
        kind: "code",
        ...(input.reason ? { reason: input.reason.slice(0, 200) } : {}),
      });
    });
  }

  /** The local card's answer to a code request. Ignored unless it is that agent's code request. */
  async submitCode(input: { agentId: string; requestId: string; code: string }): Promise<void> {
    const peeked = this.pending.get(input.requestId);
    if (!peeked || peeked.agentId !== input.agentId || peeked.kind !== "code") return;
    const entry = this.take(input.requestId);
    if (!entry) return;
    const outcome = await this.fillCodeSafely(entry.context, entry.origin, input.code);
    const base = { requestId: input.requestId, agentId: entry.agentId, origin: entry.origin };
    if (outcome.ok) {
      this.ports.emit(entry.agentId, { type: "resolved", ...base, state: "code_entered" });
      entry.resolve({ status: "code_entered", origin: entry.origin, via: "app" });
      return;
    }
    this.ports.emit(entry.agentId, {
      type: "resolved",
      ...base,
      state: "failed",
      failure: outcome.reason,
    });
    entry.resolve({ status: "failed", origin: entry.origin, reason: outcome.reason });
  }

  /** True when this agent has a live local code request with this id. */
  isCodeRequest(agentId: string, requestId: string): boolean {
    const entry = this.pending.get(requestId);
    return !!entry && entry.agentId === agentId && entry.kind === "code";
  }

  private async fillCodeSafely(
    context: FillContext,
    origin: string,
    code: string,
  ): Promise<FillOutcome> {
    try {
      return await fillCode({ broker: this.ports.broker, context, origin, code });
    } catch {
      return { ok: false, reason: "fill_failed" };
    }
  }

  cancel(agentId: string, requestId: string): void {
    if (this.isApprovalRequest(agentId, requestId)) {
      this.settleApproval(requestId, "cancelled");
      return;
    }
    this.end(agentId, requestId, "cancelled", { status: "cancelled" });
  }

  /** "Sign in on the page": the person signs in themselves while the agent waits. */
  choosePage(agentId: string, requestId: string): void {
    this.end(agentId, requestId, "page", { status: "user_signing_in_on_page" });
  }

  /** Answer to "Remember this for future runs?". Unknown, expired or foreign offers do nothing. */
  decideRemember(
    agentId: string,
    requestId: string,
    save: boolean,
    totpSecret?: string,
  ): boolean {
    const offer = this.offers.get(requestId);
    if (!offer || offer.agentId !== agentId) return false;
    const normalized = save && totpSecret?.trim() ? normalizeTotpInput(totpSecret) : undefined;
    // A malformed authenticator key leaves the offer in place and stores nothing.
    if (save && totpSecret?.trim() && !normalized) return false;
    clearTimeout(offer.timer);
    this.offers.delete(requestId);
    if (!save) return false;
    this.ports.store.write(offer.origin, {
      username: offer.username,
      password: offer.password,
      ...(normalized ? { totpSecret: normalized } : {}),
    });
    return true;
  }

  forget(origin: string): void {
    const canonical = canonicalOrigin(origin);
    if (canonical) this.ports.store.remove(canonical);
  }

  list() {
    return this.ports.store.list();
  }

  /**
   * True when this service issued the id for that agent, including a settled request and its
   * remember follow-up. The session uses it to keep a duplicate or late answer off the provider
   * path, where the raw response (and any credentials in `updatedInput`) would be forwarded.
   */
  isSiteLoginRequest(agentId: string, requestId: string): boolean {
    const base = requestId.endsWith(SITE_LOGIN_REMEMBER_SUFFIX)
      ? requestId.slice(0, -SITE_LOGIN_REMEMBER_SUFFIX.length)
      : requestId;
    const issued = this.issued.get(base);
    if (!issued) return false;
    if (issued.expiresAt <= Date.now()) {
      this.issued.delete(base);
      return false;
    }
    return issued.agentId === agentId;
  }

  /** Drops everything in flight for an agent (archive, close, revoked access). */
  dispose(agentId: string): void {
    for (const [id, entry] of this.approvals)
      if (entry.agentId === agentId) this.settleApproval(id, "cancelled");
    for (const [id, entry] of this.pending) {
      if (entry.agentId !== agentId) continue;
      this.take(id);
      entry.resolve({ status: "cancelled", origin: entry.origin });
    }
    for (const [id, offer] of this.offers) {
      if (offer.agentId !== agentId) continue;
      clearTimeout(offer.timer);
      this.offers.delete(id);
    }
  }

  /**
   * A broker failure is reported as `fill_failed` and its error is dropped. Its message is
   * outside this module's control, and a thrown error would otherwise reach session logs, the
   * activity log or the agent's tool result, and would leave the request unresolved.
   */
  private async fill(
    context: FillContext,
    origin: string,
    username: string,
    password: string,
  ): Promise<FillOutcome> {
    try {
      return await fillLogin({
        broker: this.ports.broker,
        context,
        origin,
        username,
        password,
        ...(this.ports.settle ? { settle: this.ports.settle } : {}),
      });
    } catch {
      return { ok: false, reason: "fill_failed" };
    }
  }

  private rememberIssued(agentId: string, requestId: string): void {
    const now = Date.now();
    for (const [id, entry] of this.issued) {
      if (entry.expiresAt > now) break;
      this.issued.delete(id);
    }
    while (this.issued.size >= MAX_KNOWN_REQUESTS) {
      const oldest = this.issued.keys().next();
      if (oldest.done) break;
      this.issued.delete(oldest.value);
    }
    this.issued.set(requestId, { agentId, expiresAt: now + KNOWN_REQUEST_TTL_MS });
  }

  private take(requestId: string): Pending | undefined {
    const entry = this.pending.get(requestId);
    if (!entry) return undefined;
    clearTimeout(entry.timer);
    this.pending.delete(requestId);
    return entry;
  }

  private end(
    agentId: string,
    requestId: string,
    state: "cancelled" | "page",
    result: { status: "cancelled" } | { status: "user_signing_in_on_page" },
  ) {
    const peeked = this.pending.get(requestId);
    if (!peeked || peeked.agentId !== agentId) return;
    const entry = this.take(requestId)!;
    this.ports.emit(agentId, { type: "resolved", requestId, agentId, origin: entry.origin, state });
    entry.resolve({ ...result, origin: entry.origin });
  }
}
