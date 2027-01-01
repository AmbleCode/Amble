// The approval card for a held press, on the agent's permission stream. The four choices and the card's
// wording follow hermes-conduit-desktop (guardCard in src/main/sharedBrowserGuard.ts), commit
// cc86cae54b124c5a0247ee65d67c8853e690e04e, Copyright (c) 2026 Eric, MIT.
// See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt.
import { randomUUID } from "node:crypto";
import type {
  AgentPermissionAction,
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentProvider,
} from "@getpaseo/protocol/agent-types";
import type { BrowserAutomationPressProbe } from "@getpaseo/protocol/browser-automation/press-guard";
import type { GuardKind } from "./rules.js";

export type GuardChoice = "once" | "session" | "always" | "deny";

/** Marker clients can use to recognize the card. */
export const BROWSER_PRESS_METADATA_KEY = "ambleBrowserPress";
/** How long an unanswered card stays up; after it nothing is allowed. */
const ASK_LASTS_MS = 10 * 60_000;

/** The slice of AgentManager the card needs: the same prompt stream as site sign-in. */
export interface PressPromptManager {
  getAgent(agentId: string): { provider: AgentProvider } | null;
  publishSitePrompt(agentId: string, request: AgentPermissionRequest): Promise<void>;
  resolveSitePrompt(
    agentId: string,
    requestId: string,
    resolution: AgentPermissionResponse,
  ): Promise<void>;
}

export interface PressCard {
  probe: BrowserAutomationPressProbe;
  kind: GuardKind;
  choices: readonly GuardChoice[];
  /** Typing or a script, when that is what is held. */
  act?: "type" | "script";
  /** What goes in with the press, such as a script or file names. */
  detail?: string;
  /** The page could not say what is about to be pressed. */
  unread: boolean;
  /** No parent agent may allow it: the payment card Amble permissions off keeps. */
  ownerOnly?: boolean;
}

export interface PressQuestion {
  /** The answer, or null when the card went away unanswered. */
  answer: Promise<GuardChoice | null>;
}

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

const WHY: Record<GuardKind, string> = {
  spend: "That looks like it spends money.",
  send: "That looks like it sends or posts something.",
  delete: "That looks like it deletes or cancels something.",
  script: "A script can click, send or delete on its own.",
  press: "",
  password: "Signing in or changing a password acts on your account.",
  code: "A verification code can finish a sign-in or confirm an account change.",
};

const HELD_FIELD: Partial<Record<GuardKind, string>> = {
  spend: "a card field",
  password: "a password field",
  code: "a verification code field",
};

function cardTitle({ probe, kind, unread, act }: PressCard): string {
  const where = probe.site || "this page";
  if (kind === "script") return `Let this agent run a script on ${where}?`;
  if (unread) return "Let this agent press something Amble cannot read?";
  const field = HELD_FIELD[kind];
  if (act === "script" && field) {
    const page = kind === "spend" ? "a payment page" : `a page with ${field}`;
    return `Let this agent run a script on ${page} on ${where}?`;
  }
  if (act === "type" && field) return `Let this agent type into ${field} on ${where}?`;
  if (probe.label) return `Let this agent press “${probe.label}” on ${where}?`;
  if (probe.submits) return `Let this agent send a form on ${where}?`;
  return `Let this agent press something on ${where}?`;
}

function cardDescription(card: PressCard): string {
  const why = card.unread
    ? "The browser could not say what this press lands on. If this keeps happening, update the Amble app on that computer."
    : WHY[card.kind];
  const lines = [
    why,
    card.probe.title,
    clip(card.probe.url, 200),
    card.detail ? clip(card.detail.replace(/\s+/g, " ").trim(), 300) : "",
  ];
  return lines.filter(Boolean).join("\n");
}

function cardActions(card: PressCard): AgentPermissionAction[] {
  const labels: Record<GuardChoice, string> = {
    once: "Allow once",
    session: "Allow for this chat",
    always: `Always allow on ${card.probe.site}`,
    deny: "Deny",
  };
  const variants: Record<GuardChoice, "primary" | "secondary" | "danger"> = {
    once: "primary",
    session: "secondary",
    always: "secondary",
    deny: "danger",
  };
  return card.choices.map((id) => ({
    id,
    label: labels[id],
    behavior: id === "deny" ? "deny" : "allow",
    variant: variants[id],
  }));
}

/** What was answered, for the record of who answered it. */
export interface AnsweredCard {
  title: string;
  site: string;
  kind: GuardKind;
}

interface OpenCard {
  card: PressCard;
  choices: readonly GuardChoice[];
  settle(choice: GuardChoice | null): void;
}

export class PressPrompts {
  private readonly open = new Map<string, OpenCard>();

  constructor(
    private readonly manager: PressPromptManager,
    private readonly lastsMs = ASK_LASTS_MS,
  ) {}

  /** Puts a card in the agent's chat. Null when it cannot be shown, which allows nothing. */
  async ask(agentId: string, card: PressCard): Promise<PressQuestion | null> {
    const agent = this.manager.getAgent(agentId);
    if (!agent) return null;
    const requestId = `browser-press-${randomUUID()}`;
    const key = `${agentId}\u001f${requestId}`;
    let resolve: (choice: GuardChoice | null) => void = () => {};
    const answer = new Promise<GuardChoice | null>((done) => {
      resolve = done;
    });
    const settle = (choice: GuardChoice | null): void => {
      if (!this.open.delete(key)) return;
      clearTimeout(expires);
      resolve(choice);
      const allowed = choice !== null && choice !== "deny";
      void this.manager
        .resolveSitePrompt(agentId, requestId, {
          behavior: allowed ? "allow" : "deny",
          ...(choice ? { selectedActionId: choice } : {}),
        })
        .catch(() => undefined);
    };
    const expires = setTimeout(() => settle(null), this.lastsMs);
    expires.unref?.();
    this.open.set(key, { card, choices: card.choices, settle });
    try {
      await this.manager.publishSitePrompt(agentId, {
        id: requestId,
        provider: agent.provider,
        name: "browser_press",
        kind: "other",
        title: cardTitle(card),
        description: cardDescription(card),
        metadata: { [BROWSER_PRESS_METADATA_KEY]: { site: card.probe.site, kind: card.kind } },
        actions: cardActions(card),
      });
    } catch {
      settle(null);
      return null;
    }
    return { answer };
  }

  /** Whether this is a press card still waiting for an answer. */
  isOpen(agentId: string, requestId: string): boolean {
    return this.open.has(`${agentId}\u001f${requestId}`);
  }

  /** Whether only the owner may allow this open card. */
  ownerOnly(agentId: string, requestId: string): boolean {
    return this.open.get(`${agentId}\u001f${requestId}`)?.card.ownerOnly === true;
  }

  /**
   * Answers an open card for an agent the owner lets answer; the caller checks who may. Never
   * "always". Null when the card is gone or does not offer the choice.
   */
  answerForParent(
    agentId: string,
    requestId: string,
    choice: "once" | "session" | "deny",
  ): AnsweredCard | null {
    const open = this.open.get(`${agentId}\u001f${requestId}`);
    if (!open || (choice !== "deny" && !open.choices.includes(choice))) return null;
    // Password and code cards are the owner's alone to allow.
    const { kind, ownerOnly } = open.card;
    if (choice !== "deny" && (ownerOnly || kind === "password" || kind === "code")) return null;
    open.settle(choice);
    const { card } = open;
    return { title: cardTitle(card), site: card.probe.site, kind: card.kind };
  }

  /**
   * Takes a client's answer. Null when the request is not one of these cards. Only an owner of the
   * computer may allow; a refused Allow leaves the card open for them.
   */
  respond(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
    responder: { owner: boolean },
  ): AgentPermissionResponse | null {
    const card = this.open.get(`${agentId}\u001f${requestId}`);
    if (!card) return null;
    if (response.behavior !== "allow") {
      card.settle("deny");
      return { behavior: "deny", selectedActionId: "deny" };
    }
    if (!responder.owner)
      return { behavior: "deny", message: "Only the owner of this computer can allow this." };
    // An Allow that names no offered choice is the narrowest one.
    const named = card.choices.find((choice) => choice === response.selectedActionId);
    const choice = named && named !== "deny" ? named : "once";
    card.settle(choice);
    return { behavior: "allow", selectedActionId: choice };
  }
}
