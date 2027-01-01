// The hold on the agent's browser presses. The flow (read the target, hold, ask, wait a while, look
// again before pressing, honour a late answer) is adapted from hermes-conduit-desktop (guardFor and
// askAbout in src/main/sharedBrowserApp.ts, drive in src/main/sharedBrowserHands.ts), commit
// cc86cae54b124c5a0247ee65d67c8853e690e04e, Copyright (c) 2026 Eric, MIT.
// See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt.
import type {
  BrowserAutomationPressInput,
  BrowserAutomationPressProbe,
} from "@getpaseo/protocol/browser-automation/press-guard";
import type { BrowserAutomationCommand } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import {
  browserToolsFailure,
  type BrowserToolsResponsePayload,
} from "../../../server/browser-tools/errors.js";
import type { PressGuardBook } from "./book.js";
import type { GuardChoice, PressCard, PressPrompts, PressQuestion } from "./prompts.js";
import {
  heldKind,
  sendsPayment,
  wordKind,
  type GuardKind,
  type GuardLevel,
  type OptionalCard,
  type SecretField,
} from "./rules.js";

/** How long one tool call waits for the answer before the agent is told the press is held. */
const HOLD_WAIT_MS = 45_000;

export interface GuardedPress {
  agentId?: string;
  requestId: string;
  command: BrowserAutomationCommand;
  /** Asks the tab's own browser host what `input` would land on. */
  probe(input: BrowserAutomationPressInput): Promise<BrowserToolsResponsePayload>;
}

interface Planned {
  input: BrowserAutomationPressInput;
  /** Held as this whatever the page says it is. */
  as?: GuardKind;
  detail?: string;
}

/** The press a command makes, or null for one that presses nothing. */
export function pressOf(command: BrowserAutomationCommand): Planned | null {
  switch (command.command) {
    case "click":
      return { input: { kind: "click", ref: command.args.ref } };
    case "keypress":
      return {
        input: {
          kind: "key",
          key: command.args.key.slice(0, 64),
          ...(command.args.ref ? { ref: command.args.ref } : {}),
        },
      };
    case "drag":
      return { input: { kind: "drop", ref: command.args.targetRef } };
    case "select":
      return {
        input: { kind: "select", ref: command.args.ref, value: command.args.value.slice(0, 4096) },
      };
    case "upload":
      // Many pages send a file the moment it is chosen.
      return { input: { kind: "page" }, as: "send", detail: command.args.filePaths.join(", ") };
    case "evaluate":
      return { input: { kind: "page" }, as: "script", detail: command.args.function };
    default:
      return null;
  }
}

interface Look {
  outcome: "press" | "nothing" | "unknown";
  probe: BrowserAutomationPressProbe;
}

const UNREAD: Look = {
  outcome: "unknown",
  probe: {
    mode: "click",
    label: "",
    control: "other",
    submits: false,
    writes: false,
    pays: false,
    site: "",
    url: "",
    title: "",
  },
};

/** Failures that mean nothing could be pressed anyway: the agent gets them as they are. */
const NOTHING_TO_PRESS = new Set([
  "browser_stale_ref",
  "browser_tab_not_found",
  "browser_tab_closed",
]);

const signOf = (probe: BrowserAutomationPressProbe, kind: GuardKind, detail: string): string =>
  [probe.site, kind, probe.label.toLowerCase(), detail].join("\u001f");

const samePress = (before: Look, after: Look): boolean =>
  before.outcome === after.outcome &&
  before.probe.label === after.probe.label &&
  before.probe.site === after.probe.site &&
  before.probe.control === after.probe.control &&
  before.probe.shortcut === after.probe.shortcut &&
  before.probe.secret === after.probe.secret;

/** A command that puts text into a field. The text is left behind: it never reaches a card. */
function typingOf(command: BrowserAutomationCommand): BrowserAutomationPressInput | null {
  if (command.command === "fill") return { kind: "type", ref: command.args.ref };
  const ref = "ref" in command.args && command.args.ref ? { ref: String(command.args.ref) } : {};
  if (command.command === "type") return { kind: "type", ...ref };
  // One character at a time types just as well.
  if (command.command !== "keypress") return null;
  const key = command.args.key.split("+").pop() || "+";
  return key.length === 1 || key === "Space" ? { kind: "type", ...ref } : null;
}

interface Asking {
  question: Promise<PressQuestion | null>;
  answer: Promise<GuardChoice | null>;
  /** Calls waiting on the answer now; with none, an "allow once" is kept for the next try. */
  waiters: number;
  /** An "allow once" presses once, however many calls were waiting. */
  used: boolean;
}

export interface PressTrustCheck {
  check(input: {
    agentId: string;
    kind: GuardKind;
    probe: BrowserAutomationPressProbe;
    detail?: string;
  }): Promise<boolean>;
}

export interface PressGuardOptions {
  book: PressGuardBook;
  prompts: Pick<PressPrompts, "ask">;
  /** Whether the agent is still working: an answer after Stop presses nothing. */
  isLive(agentId: string): boolean;
  /** Whether the agent is in a mode that asks for nothing, such as Bypass or Full Access. */
  skipsPrompts?(agentId: string): boolean;
  /**
   * Optional owner-words check (adapted from n8n-io/nod): when it proves the person's own recent
   * messages cover this exact press, a held "ask" press goes ahead without another card. Any
   * error, doubt, unread target or script falls back to asking.
   */
  trust?: PressTrustCheck;
  /** Whether the owner turned Amble permissions off for this agent, which is their own. */
  ambleOff?(agentId: string): Promise<boolean>;
  /** Whether others can send this chat messages; there every card is still asked. */
  isSharedChat?(agentId: string): boolean;
  /** Writes in the agent's chat what went ahead because the owner turned its card off. */
  note?(agentId: string, message: string): Promise<unknown>;
  waitMs?: number;
}

export class BrowserPressGuard {
  private readonly asking = new Map<string, Asking>();

  constructor(private readonly options: PressGuardOptions) {}

  /** Null lets the command through; anything else is the agent's answer and nothing is pressed. */
  async check(press: GuardedPress): Promise<BrowserToolsResponsePayload | null> {
    // The owner's own agent with Amble permissions off: only a payment press is still held.
    if (press.agentId && (await this.options.ambleOff?.(press.agentId)))
      return this.checkPayment(press);
    const level = this.options.book.level;
    // A mode that skips prompts covers the ordinary cards, not payments or a field set to "ask".
    const quiet = this.off(level, press.agentId);
    const typed = await this.checkTyping(press, level);
    if (typed) return typed;
    const planned = pressOf(press.command);
    if (!planned) return null;

    const looked = await this.look(press, planned.input);
    if ("ok" in looked) return looked;
    const kind =
      this.alwaysAsked(planned, looked) ??
      (quiet ? await this.unreadPayment(press, planned, looked) : heldAs(level, planned, looked));
    if (!kind) return null;
    return this.hold(press, { level, planned, looked, kind });
  }

  /**
   * The one card Amble permissions off keeps: a press that pays or orders, read as it is when they
   * are on. Typing and scripts are not presses. The owner's Payments choice still applies.
   */
  private async checkPayment(press: GuardedPress): Promise<BrowserToolsResponsePayload | null> {
    const { book } = this.options;
    const planned = pressOf(press.command);
    if (book.payments !== "ask" || !planned || planned.as) return null;
    const looked = await this.look(press, planned.input);
    if ("ok" in looked) return looked;
    const kind =
      this.alwaysAsked(planned, looked) ??
      sentPayment(looked) ??
      (await this.unreadPayment(press, planned, looked));
    return kind
      ? this.hold(press, { level: book.level, planned, looked, kind, ownerOnly: true })
      : null;
  }

  /** What is held in every agent mode and at every level: payments, and fields set to "ask". */
  private alwaysAsked(planned: Planned, looked: Look): GuardKind | null {
    const { book } = this.options;
    const { probe, outcome } = looked;
    const pays = book.payments === "ask";
    if (planned.as === "script") {
      if (pays && (probe.pays || probe.secrets?.includes("card"))) return "spend";
      const field = (["password", "code"] as const).find(
        (name) => book.secretField(name) === "ask" && probe.secrets?.includes(name),
      );
      return field ?? null;
    }
    if (!pays || planned.as || outcome !== "press") return null;
    return heldKind("ask", probe) === "spend" ? "spend" : null;
  }

  /** A press that cannot be read, such as in a payment frame, on a page that takes a payment. */
  private async unreadPayment(
    press: GuardedPress,
    planned: Planned,
    looked: Look,
  ): Promise<GuardKind | null> {
    if (looked.outcome !== "unknown" || planned.input.kind === "page") return null;
    return (await this.onPaymentPage(press)) ? "spend" : null;
  }

  private async onPaymentPage(press: GuardedPress): Promise<boolean> {
    if (this.options.book.payments !== "ask") return false;
    const page = await this.look(press, { kind: "page" });
    return !("ok" in page) && page.probe.pays;
  }

  /** Asks before text goes into a card field, or a password or code field set to "ask". */
  private async checkTyping(
    press: GuardedPress,
    level: GuardLevel,
  ): Promise<BrowserToolsResponsePayload | null> {
    const input = typingOf(press.command);
    const { book } = this.options;
    const asks = (field: SecretField) => book.secretField(field) === "ask";
    const fields = asks("password") || asks("code");
    if (!input || !(fields || book.payments === "ask")) return null;
    const looked = await this.look(press, input);
    if ("ok" in looked) return looked;
    let kind: GuardKind | null = null;
    const { secret } = looked.probe;
    if (looked.outcome === "unknown") {
      // A field that cannot be read might be any of them.
      if (await this.onPaymentPage(press)) kind = "spend";
      else if (fields) kind = "press";
    } else if (secret === "card") {
      if (book.payments === "ask") kind = "spend";
    } else if (secret && asks(secret)) kind = secret;
    return kind ? this.hold(press, { level, planned: { input }, looked, kind }) : null;
  }

  private async hold(
    press: GuardedPress,
    held: {
      level: GuardLevel;
      planned: Planned;
      looked: Look;
      kind: GuardKind;
      ownerOnly?: boolean;
    },
  ): Promise<BrowserToolsResponsePayload | null> {
    const { level, planned, looked, kind } = held;
    const { probe } = looked;
    const agentId = press.agentId;
    if (!agentId) return refuse(press, COULD_NOT_ASK);
    // A script or a set of files is allowed as itself: "once" for one is not "once" for another.
    const sign = signOf(probe, kind, planned.detail ?? "");
    if (this.options.book.allowed(agentId, probe.site, kind)) return null;
    if (this.options.book.takeOnce(agentId, sign)) return null;
    if (await this.turnedOff(agentId, held)) return null;
    if (await this.trusted(agentId, held)) return null;

    const act = actOf(planned);
    const entry = this.ask(agentId, sign, {
      probe,
      kind,
      unread: looked.outcome === "unknown",
      choices: choicesFor(level, probe.site, kind, act),
      ...(act ? { act } : {}),
      ...(held.ownerOnly ? { ownerOnly: true } : {}),
      ...(planned.detail ? { detail: planned.detail } : {}),
    });
    const answer = await this.wait(entry);
    if (answer === "late") return refuse(press, heldNote(probe, kind), true);
    if (answer === "unasked") return refuse(press, COULD_NOT_ASK);
    if (answer === null || answer === "deny") return refuse(press, deniedNote(probe));
    if (answer === "once") {
      if (entry.used) return refuse(press, heldNote(probe, kind), true);
      entry.used = true;
    }
    if (!this.options.isLive(agentId)) return refuse(press, STOPPED);
    // The page had time to change under the question: what is pressed is what was asked about.
    const again = await this.look(press, planned.input);
    if ("ok" in again) return again;
    return samePress(looked, again) ? null : refuse(press, PAGE_CHANGED);
  }

  /**
   * Whether the owner turned this card off, read at each press. "Every press", a shared chat and an
   * unread page are asked whatever was chosen. A payment page is asked about while payments are, and
   * a script needs every secret field on its page turned off too.
   */
  private async turnedOff(
    agentId: string,
    held: { level: GuardLevel; planned: Planned; looked: Look; kind: GuardKind },
  ): Promise<boolean> {
    const { level, planned, looked, kind } = held;
    const { probe } = looked;
    const card = optionalCard(planned, kind, probe);
    const { book } = this.options;
    if (level !== "ask" || looked.outcome !== "press" || !card) return false;
    const pays = book.payments === "ask";
    if (card === "payments" ? pays : book.asks(card)) return false;
    if ((probe.pays && pays) || this.options.isSharedChat?.(agentId) === true) return false;
    const off = (field: "password" | "code" | "card") =>
      field === "card" ? !pays : book.secretField(field) === "off";
    if (card === "script" && !probe.secrets?.every(off)) return false;
    const where = probe.site || "this page";
    await this.options
      .note?.(agentId, `Not asked (your browser settings): ${CARD_WORDS[card]} on ${where}`)
      .catch(() => undefined);
    return true;
  }

  /** Covered by the person's own words: no card is needed. */
  private async trusted(
    agentId: string,
    held: { level: GuardLevel; planned: Planned; looked: Look; kind: GuardKind },
  ): Promise<boolean> {
    const { level, planned, kind } = held;
    const { probe, outcome } = held.looked;
    const trust = this.options.trust;
    if (level !== "ask" || outcome !== "press" || !probe.site || !trust) return false;
    if (actOf(planned) || kind === "password" || kind === "code") return false;
    const detail = planned.detail ? { detail: planned.detail } : {};
    return trust.check({ agentId, kind, probe, ...detail }).catch(() => false);
  }

  /** A mode that asks for nothing covers these cards too, unless the owner chose otherwise. */
  private off(level: GuardLevel, agentId: string | undefined): boolean {
    if (level !== "ask") return level === "never";
    if (this.options.book.askUnattended) return false;
    return agentId !== undefined && this.options.skipsPrompts?.(agentId) === true;
  }

  private async wait(entry: Asking): Promise<GuardChoice | null | "late" | "unasked"> {
    if (!(await entry.question)) return "unasked";
    entry.waiters++;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outcome = await Promise.race([
      entry.answer,
      new Promise<"late">((resolve) => {
        timer = setTimeout(() => resolve("late"), this.options.waitMs ?? HOLD_WAIT_MS);
      }),
    ]);
    clearTimeout(timer);
    entry.waiters--;
    return outcome;
  }

  private async look(
    press: GuardedPress,
    input: BrowserAutomationPressInput,
  ): Promise<Look | BrowserToolsResponsePayload> {
    let payload: BrowserToolsResponsePayload;
    try {
      payload = await press.probe(input);
    } catch {
      return UNREAD;
    }
    if (!payload.ok) {
      return NOTHING_TO_PRESS.has(payload.error.code)
        ? { ...payload, requestId: press.requestId }
        : UNREAD;
    }
    const result = payload.result;
    if (result.command !== "probe_press") return UNREAD;
    if (result.outcome === "nothing") return { ...UNREAD, outcome: "nothing" };
    return result.outcome === "press" && result.press
      ? { outcome: "press", probe: result.press }
      : UNREAD;
  }

  private ask(agentId: string, sign: string, card: PressCard): Asking {
    const id = `${agentId}\u001f${sign}`;
    const had = this.asking.get(id);
    if (had) return had;
    const question = this.options.prompts.ask(agentId, card);
    const entry: Asking = {
      question,
      waiters: 0,
      used: false,
      answer: question.then(async (asked) => {
        const choice = asked ? await asked.answer : null;
        this.asking.delete(id);
        const { book } = this.options;
        if (choice === "session") book.allowChat(agentId, card.probe.site, card.kind);
        if (choice === "always")
          await book.allowAlways(card.probe.site, card.kind).catch(() => undefined);
        // Answered after the agent stopped waiting: its next try at this press goes in.
        if (choice === "once" && entry.waiters === 0) book.allowOnce(agentId, sign);
        return choice;
      }),
    };
    this.asking.set(id, entry);
    return entry;
  }
}

/**
 * A payment that reads as sending: an order or payment by its words, or any button or form sent in
 * on a page that takes a payment. What deletes or cancels is not one.
 */
function sentPayment({ probe, outcome }: Look): GuardKind | null {
  if (outcome !== "press" || (probe.control === "field" && probe.mode === "click")) return null;
  if (wordKind(probe.label) === "delete") return null;
  const onPaymentPage = probe.pays && (probe.control === "button" || probe.submits);
  return onPaymentPage || sendsPayment(probe.label) ? "spend" : null;
}

function heldAs(level: GuardLevel, planned: Planned, looked: Look): GuardKind | null {
  if (looked.outcome === "nothing") return null;
  if (planned.as) return planned.as;
  // What cannot be read is asked about, whatever the level.
  return looked.outcome === "unknown" ? "press" : heldKind(level, looked.probe);
}

/** Typing into a field or running a script, as opposed to pressing something. */
function actOf(planned: Planned): PressCard["act"] {
  if (planned.input.kind === "type") return "type";
  return planned.as === "script" ? "script" : undefined;
}

/** The choice that turns this card off, if there is one. */
function optionalCard(
  planned: Planned,
  kind: GuardKind,
  probe: BrowserAutomationPressProbe,
): OptionalCard | "payments" | null {
  if (kind === "spend") return actOf(planned) ? null : "payments";
  if (planned.input.kind === "page" && kind === "send") return "upload";
  if (kind === "script" || kind === "send" || kind === "delete") return kind;
  return kind === "press" && probe.shortcut ? "keys" : null;
}

const CARD_WORDS: Record<OptionalCard | "payments", string> = {
  script: "ran a script",
  send: "sent or submitted",
  upload: "uploaded files",
  delete: "deleted or cancelled",
  keys: "pressed a shortcut key",
  payments: "bought or paid",
};

/**
 * "Always" needs a site to remember, and is not offered while every press is asked about, for
 * password and code fields, or for typing and scripts held for the field or page they touch.
 */
function choicesFor(
  level: GuardLevel,
  site: string,
  kind: GuardKind,
  act: PressCard["act"],
): GuardChoice[] {
  if (!site) return ["once", "deny"];
  const narrow =
    level === "every" ||
    act === "type" ||
    kind === "password" ||
    kind === "code" ||
    (act === "script" && kind !== "script");
  return narrow ? ["once", "session", "deny"] : ["once", "session", "always", "deny"];
}

function refuse(
  press: GuardedPress,
  message: string,
  retryable = false,
): BrowserToolsResponsePayload {
  return browserToolsFailure({
    requestId: press.requestId,
    code: "browser_denied",
    message,
    retryable,
  });
}

const COULD_NOT_ASK =
  "Amble could not ask the user to allow this, so nothing was pressed. Tell the user what you were about to press and let them decide.";
const STOPPED = "This chat was stopped while the question was open, so nothing was pressed.";
const PAGE_CHANGED =
  "The page changed while the user was deciding, so nothing was pressed. Take a new browser_snapshot, then try again.";

const KIND_WORDS: Record<GuardKind, string> = {
  spend: "it looks like it spends money",
  send: "it looks like it sends or posts something",
  delete: "it looks like it deletes or cancels something",
  script: "a script can click, send or delete on its own",
  press: "the user is asked before this press",
  password: "it types into a password field",
  code: "it types into a verification code field",
};

function pressWords(probe: BrowserAutomationPressProbe): string {
  const where = probe.site || "this page";
  return probe.label ? `pressing “${probe.label}” on ${where}` : `this action on ${where}`;
}

const heldNote = (probe: BrowserAutomationPressProbe, kind: GuardKind): string =>
  `Amble held this and did nothing: ${pressWords(probe)} needs the user's OK (${KIND_WORDS[kind]}). They are being asked on a card in this chat. Tell them in a sentence what you are waiting for, then either make the same call again to wait for their answer or end your turn. Do not look for another way to do it.`;

const deniedNote = (probe: BrowserAutomationPressProbe): string =>
  `The user did not allow ${pressWords(probe)}. Nothing was pressed. Do not try it again or do the same thing another way; ask the user what they want instead.`;
