import {
  computerScreenModel,
  type ComputerScreenInput,
  type ComputerScreenModel,
} from "./computer-pane-model";
import { botsComputerPaneKeys as K } from "./computer-pane-keys";

/**
 * The Terminal tab's state. There is one wheel for the whole computer, and the Terminal tab is
 * the same card, row and Take control as the screen.
 * This does the same: the control state is the screen's (`computerScreenModel`, the live-browser
 * hold), and only the words and the surface differ. Pure, so every state is testable.
 */
export type BotTerminalList = "loading" | "failed" | "ready";

export interface ComputerTerminalInput extends Omit<
  ComputerScreenInput,
  "localWebview" | "paused"
> {
  list: BotTerminalList;
  /** The Bot's terminal to show, or null when it has none (yet). */
  terminalId: string | null;
}

export interface ComputerTerminalModel extends ComputerScreenModel {
  /** Keystrokes reach the shell only while this person holds the computer. */
  typing: boolean;
}

const T = K.terminal;

/** Kinds that never show a terminal: nothing to show, or this person may not watch. */
const NO_TERMINAL_KINDS = new Set(["no_chat", "offline", "denied"]);

/** Terminal wording per control state; kinds not listed keep the screen's words. */
const WORDS: Partial<Record<ComputerScreenModel["kind"], Partial<ComputerScreenModel>>> = {
  no_chat: { detail: T.detail.noChat },
  offline: { detail: T.detail.offline },
  denied: { status: T.status.denied, detail: T.detail.denied },
  unsupported: { status: T.status.noControl, detail: T.detail.noControl },
  no_grant: { detail: T.detail.noGrant },
  failed: { status: T.status.controlFailed },
  loading: { status: T.status.checking },
  bot_has_control: { detail: T.detail.botHas },
  you_have_control: { detail: T.detail.youHave },
  recovery: { status: T.status.recovery, detail: T.detail.recovery },
};

export function computerTerminalModel(input: ComputerTerminalInput): ComputerTerminalModel {
  const { list, terminalId, ...rest } = input;
  const control = computerScreenModel({ ...rest, paused: false, localWebview: false });
  const words = WORDS[control.kind] ?? {};
  const noSurface = { surface: "none" as const, typing: false };
  if (NO_TERMINAL_KINDS.has(control.kind))
    return { ...control, ...words, action: null, actionLabel: null, ...noSurface };

  const quiet = {
    ...control,
    action: null,
    actionLabel: null,
    actionDisabled: false,
    actionPending: false,
    offerSettings: false,
    hideSettings: false,
    offerRetry: false,
    reason: "",
    ...noSurface,
  };
  if (list === "loading")
    return { ...quiet, kind: "loading", tone: "neutral", status: T.status.loading, detail: null };
  if (list === "failed")
    return {
      ...quiet,
      kind: "failed",
      tone: "problem",
      status: T.status.listFailed,
      detail: K.detail.failed,
      offerRetry: true,
    };
  if (terminalId === null)
    return {
      ...quiet,
      kind: "no_terminal",
      tone: "neutral",
      status: T.status.none,
      detail: T.detail.none,
    };

  const action = control.action === "check" ? { actionLabel: T.action.check } : {};
  return {
    ...control,
    ...words,
    ...action,
    surface: "terminal",
    typing: control.kind === "you_have_control",
  };
}

interface TerminalListEntry {
  id: string;
  createdAt?: string | null;
  isScript?: boolean;
}

/**
 * The terminal to show: the newest one the Bot opened. Workspace scripts are not the Bot's shell. A
 * terminal without a creation time sorts as oldest, and a tie keeps the later one in the list.
 */
export function pickBotTerminal(terminals: readonly TerminalListEntry[]): string | null {
  let best: { id: string; at: number } | null = null;
  for (const terminal of terminals) {
    if (terminal.isScript) continue;
    const at = terminal.createdAt ? Date.parse(terminal.createdAt) : Number.NaN;
    const time = Number.isNaN(at) ? Number.NEGATIVE_INFINITY : at;
    if (!best || time >= best.at) best = { id: terminal.id, at: time };
  }
  return best?.id ?? null;
}
