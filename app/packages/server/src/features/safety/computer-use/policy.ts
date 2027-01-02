import { ComputerUseError } from "./errors.js";
import { ambleControlOf, isAppAllowlisted, type ComputerUseSettings } from "./settings.js";

/**
 * The nine tools Open Computer Use exposes, in Amble's desktop_* namespace.
 * Bot specialists retain the established computer_* browser tools; these
 * names must stay disjoint. Provider policy denylists use the exact desktop_* names.
 */
export const COMPUTER_USE_TOOL_NAMES = [
  "desktop_list_apps",
  "desktop_get_app_state",
  "desktop_click",
  "desktop_secondary_action",
  "desktop_scroll",
  "desktop_drag",
  "desktop_type_text",
  "desktop_press_key",
  "desktop_set_value",
] as const;

export type ComputerUseToolName = (typeof COMPUTER_USE_TOOL_NAMES)[number];

/** Not a helper tool: it asks the person to allowlist an app, so it never reaches the desktop. */
export const COMPUTER_REQUEST_APP_ACCESS_TOOL = "desktop_request_app_access";

/** Tells the model the one sanctioned way to get an unlisted app, instead of working around it. */
export const REQUEST_ACCESS_HINT = `To use another app, call ${COMPUTER_REQUEST_APP_ACCESS_TOOL} with its exact name; the person is asked to approve, and nothing is added until they do.`;

interface ComputerUseToolSpec {
  /** The helper's own tool name. */
  readonly ocu: string;
  /** Whether the call must name an allowlisted app. */
  readonly requiresApp: boolean;
}

const TOOL_SPECS: Record<ComputerUseToolName, ComputerUseToolSpec> = {
  desktop_list_apps: { ocu: "list_apps", requiresApp: false },
  desktop_get_app_state: { ocu: "get_app_state", requiresApp: true },
  desktop_click: { ocu: "click", requiresApp: true },
  desktop_secondary_action: { ocu: "perform_secondary_action", requiresApp: true },
  desktop_scroll: { ocu: "scroll", requiresApp: true },
  desktop_drag: { ocu: "drag", requiresApp: true },
  desktop_type_text: { ocu: "type_text", requiresApp: true },
  desktop_press_key: { ocu: "press_key", requiresApp: true },
  desktop_set_value: { ocu: "set_value", requiresApp: true },
};

export function isComputerUseToolName(value: string): value is ComputerUseToolName {
  return Object.hasOwn(TOOL_SPECS, value);
}

export function computerUseToolSpec(name: ComputerUseToolName): ComputerUseToolSpec {
  return TOOL_SPECS[name];
}

export interface ComputerUseDecision {
  /** The helper tool to call. */
  readonly ocuTool: string;
  /** The app the call is bound to, when the tool is app-scoped. */
  readonly app?: string;
}

/**
 * Decide whether a call may proceed. Throws a `ComputerUseError` on refusal.
 *
 * The typed name is checked before the helper is contacted, so a disabled switch
 * or an unlisted name never spawns a session. The check is exact after
 * normalization. On Windows the service then resolves the name to a running
 * process and sends only that pid to the helper, so a name that also matches a
 * window title cannot reach another app.
 */
export function decideComputerUseCall(
  settings: ComputerUseSettings,
  name: string,
  input: unknown,
  /** True for Amble's own names (never the helper). Absent means no app is Amble. */
  isAmbleName?: (app: string) => boolean,
  /** "Amble permissions" off: no app list applies. Amble itself stays as the owner set it. */
  anyApp = false,
): ComputerUseDecision {
  if (!isComputerUseToolName(name)) {
    throw new ComputerUseError("COMPUTER_USE_INPUT_INVALID", `Unknown computer-use tool: ${name}`);
  }
  if (!settings.enabled) {
    throw new ComputerUseError(
      "COMPUTER_USE_DISABLED",
      "Computer use is off on this computer. The host owner must turn it on and allowlist the app.",
    );
  }
  const spec = TOOL_SPECS[name];
  if (!spec.requiresApp) return { ocuTool: spec.ocu };

  const app = readApp(input);
  if (!app) {
    throw new ComputerUseError(
      "COMPUTER_USE_INPUT_INVALID",
      `${name} requires an "app" naming one of the allowlisted applications.`,
    );
  }
  // Amble in "ask" mode is approved per action by the service, so the list does not decide it.
  const amble = ambleControlOf(settings);
  if (isAmbleName?.(app) && amble.enabled && amble.mode === "ask")
    return { ocuTool: spec.ocu, app };
  if (!isAppAllowlisted(settings, app) && !(anyApp && !isAmbleName?.(app))) {
    throw new ComputerUseError(
      "COMPUTER_USE_APP_NOT_ALLOWED",
      `"${app}" is not on this computer's allowlist. If the person wants you to control it, call ${COMPUTER_REQUEST_APP_ACCESS_TOOL} to ask them to allow it, then retry once it reports allowed. Do not try another way to reach the app.`,
    );
  }
  return { ocuTool: spec.ocu, app };
}

function readApp(input: unknown): string | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const app = (input as { app?: unknown }).app;
  if (typeof app !== "string") return undefined;
  const trimmed = app.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
