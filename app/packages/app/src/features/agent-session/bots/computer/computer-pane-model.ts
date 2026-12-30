import type { BotLiveBrowserResult } from "@getpaseo/protocol/bot-live-browser";
import { liveViewModel, type LiveViewAction } from "./live-browser-model";

import { botsComputerPaneKeys as K } from "./computer-pane-keys";

/**
 * The Bot's Computer pane: which state the Screen tab is in and what it offers. Pure, so every
 * state is testable without a host. Strings are i18n keys (see computer-pane-keys.ts) passed to `t`.
 */
export type ComputerPaneTab = "screen" | "terminal";

export type ComputerScreenKind =
  /** No conversation exists for the Bot yet, so there is no browser to show. */
  | "no_chat"
  /** Terminal tab only: the Bot has not opened a terminal. */
  | "no_terminal"
  | "offline"
  /** The computer is connected but does not offer the live screen. */
  | "unsupported"
  | "loading"
  /** The host refused this person (Owner only). */
  | "denied"
  /** The Bot has no browser access on that computer (grant missing or revoked). */
  | "no_grant"
  | "failed"
  | "bot_has_control"
  | "help"
  /** The person asked to take control and the host has not answered yet. */
  | "transitioning"
  | "handing_back"
  | "you_have_control"
  | "other_has_control"
  | "recovery"
  | "interrupted";

export type ComputerScreenTone = "neutral" | "attention" | "problem";

/** What the screen area draws. `webview` is the real Browser tab, used only on this computer. */
export type ComputerScreenSurface = "frame" | "webview" | "paused" | "terminal" | "none";

export interface ComputerScreenInput {
  hasChat: boolean;
  hostOnline: boolean;
  /** Host advertises `botLiveBrowser`. */
  supported: boolean;
  result: BotLiveBrowserResult | null;
  errorCode: string | null;
  /** A refresh or request failed (the code may be unknown). */
  failed: boolean;
  busyAction: "take" | "cancel" | "release" | "check" | null;
  paused: boolean;
  /** The Bot's tab is the real workspace Browser tab on this computer. */
  localWebview: boolean;
  /**
   * The host refused a screenshot because there is no browser grant. Reading who has control needs
   * no grant, so this is the only sign that Take control would be refused too.
   */
  noGrant?: boolean;
  /** The agent's own browser while it drives it (ADR-0362), watched when there is no grant. */
  watched?: "frame" | "paused" | null;
}

export interface ComputerScreenModel {
  kind: ComputerScreenKind;
  tone: ComputerScreenTone;
  /** i18n key of the status line. */
  status: string;
  /** i18n key of an optional second line; may use `{{name}}` (the computer). */
  detail: string | null;
  reason: string;
  action: LiveViewAction;
  actionLabel: string | null;
  actionDisabled: boolean;
  actionPending: boolean;
  surface: ComputerScreenSurface;
  /**
   * The Bot's computer settings are the way forward (grants live there), so the footer's always-present
   * settings button is the emphasized action. In every other state it is a quiet secondary button.
   */
  offerSettings: boolean;
  /** The computer settings cannot change this state (it is not about grants), so the button is omitted. */
  hideSettings: boolean;
  /** Offer a retry that re-reads the host. */
  offerRetry: boolean;
}

const NONE = {
  action: null,
  actionLabel: null,
  actionDisabled: false,
  actionPending: false,
  surface: "none",
  offerSettings: false,
  hideSettings: false,
  offerRetry: false,
  reason: "",
} as const;

function stateless(
  kind: ComputerScreenKind,
  tone: ComputerScreenTone,
  status: string,
  detail: string | null,
  extra: Partial<ComputerScreenModel> = {},
): ComputerScreenModel {
  return { ...NONE, kind, tone, status, detail, ...extra };
}

function errorModel(code: string | null): ComputerScreenModel {
  if (code === "BOT_LIVE_DENIED")
    return stateless("denied", "problem", K.status.denied, K.detail.denied);
  if (code === "BOT_LIVE_REVOKED")
    return stateless("no_grant", "problem", K.status.noGrant, K.detail.noGrant, {
      offerSettings: true,
    });
  if (code === "BOT_CAPABILITY_UNAVAILABLE")
    return stateless("unsupported", "attention", K.status.unsupported, K.detail.unsupported, {
      hideSettings: true,
    });
  return stateless("failed", "problem", K.status.failed, K.detail.failed, { offerRetry: true });
}

/** No browser grant: say so, and show the watch-only picture when the agent is browsing. */
function noGrantModel(watched: "frame" | "paused" | null): ComputerScreenModel {
  const model = errorModel("BOT_LIVE_REVOKED");
  if (!watched) return model;
  return { ...model, detail: K.detail.watching, surface: watched };
}

/** States that exist before the host has answered. */
function beforeResult(input: ComputerScreenInput): ComputerScreenModel | null {
  if (!input.hasChat) return stateless("no_chat", "neutral", K.status.noChat, K.detail.noChat);
  if (!input.hostOnline)
    return stateless("offline", "attention", K.status.offline, K.detail.offline);
  if (!input.supported && !input.result) {
    const unsupported = errorModel("BOT_CAPABILITY_UNAVAILABLE");
    // On this computer the real Browser tab still works; only the control state is unknown.
    if (input.localWebview)
      return {
        ...unsupported,
        detail: K.detail.unsupportedLocal,
        surface: "webview",
      };
    return unsupported;
  }
  if (!input.result) {
    if (input.failed || input.errorCode) return errorModel(input.errorCode);
    return stateless("loading", "neutral", K.status.loading, null);
  }
  return null;
}

/** Maps the host's control state and the view's own pending state to one truthful screen model. */
export function computerScreenModel(input: ComputerScreenInput): ComputerScreenModel {
  const model = controlModel(input);
  // The computer refuses this device: say so instead of offering a button it will refuse.
  if (input.result?.takeoverOff && model.action === "take")
    return { ...model, action: null, actionLabel: null, detail: K.detail.takeoverOff };
  // Only the states that would offer Take control: a hold or a recovery still needs its own button.
  if (input.noGrant && model.action === "take") return noGrantModel(input.watched ?? null);
  return model;
}

/** The screen as the control state alone describes it, before the browser grant is considered. */
function controlModel(input: ComputerScreenInput): ComputerScreenModel {
  const early = beforeResult(input);
  if (early || !input.result) return early ?? errorModel(null);
  const { result } = input;
  const live = liveViewModel(
    result.state,
    result.heldByYou,
    result.interactive && !input.localWebview,
  );
  const reason = result.state.request?.status === "waiting" ? result.state.request.reason : "";
  const surfaceFor = (webview: boolean): ComputerScreenSurface => {
    if (webview) return "webview";
    return input.paused ? "paused" : "frame";
  };
  const base = {
    action: live.action,
    actionLabel: null as string | null,
    actionDisabled: input.busyAction !== null,
    actionPending: input.busyAction !== null,
    offerSettings: false,
    hideSettings: false,
    offerRetry: false,
    reason,
  };
  const actionLabel = (): string | null => {
    if (live.action === "take") return K.action.take;
    if (live.action === "release") return K.action.release;
    if (live.action === "check") return K.action.check;
    return null;
  };

  if (input.busyAction === "take")
    return {
      ...base,
      kind: "transitioning",
      tone: "attention",
      status: K.status.transitioning,
      detail: null,
      actionLabel: K.action.take,
      surface: surfaceFor(false),
    };
  if (input.busyAction === "release")
    return {
      ...base,
      kind: "handing_back",
      tone: "attention",
      status: K.status.handingBack,
      detail: null,
      actionLabel: K.action.release,
      surface: surfaceFor(false),
    };

  switch (live.kind) {
    case "driving": {
      if (!result.heldByYou)
        return {
          ...base,
          kind: "other_has_control",
          tone: "attention",
          status: K.status.otherHasControl,
          detail: K.detail.otherPaused,
          actionLabel: actionLabel(),
          surface: surfaceFor(false),
        };
      const webview = input.localWebview;
      let detail: string = K.detail.youPaused;
      if (!result.interactive && !webview) detail = K.detail.youTab;
      return {
        ...base,
        kind: "you_have_control",
        tone: "neutral",
        status: K.status.youHaveControl,
        detail,
        actionLabel: actionLabel(),
        surface: surfaceFor(webview),
      };
    }
    case "recovery":
      return {
        ...base,
        kind: "recovery",
        tone: "attention",
        status: K.status.recovery,
        detail: K.detail.recovery,
        actionLabel: actionLabel(),
        surface: surfaceFor(false),
      };
    case "help":
      return {
        ...base,
        kind: "help",
        tone: "attention",
        status: K.status.help,
        // A reason the Bot gave replaces the generic line; it is shown as written.
        detail: reason ? null : K.detail.helpDefault,
        actionLabel: actionLabel(),
        surface: surfaceFor(false),
      };
    case "interrupted":
      return {
        ...base,
        kind: "interrupted",
        tone: "attention",
        status: K.status.interrupted,
        detail: K.detail.interrupted,
        actionLabel: actionLabel(),
        surface: surfaceFor(false),
      };
    default:
      return {
        ...base,
        kind: "bot_has_control",
        tone: "neutral",
        status: K.status.botHasControl,
        detail: result.interactive ? null : K.detail.screenshots,
        actionLabel: actionLabel(),
        surface: surfaceFor(false),
      };
  }
}
