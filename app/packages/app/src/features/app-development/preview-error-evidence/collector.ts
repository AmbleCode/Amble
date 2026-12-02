import { openEvidence, type PreviewErrorScope } from "./store";
export interface PreviewConsoleGuest {
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
}
interface CollectionState {
  presented: boolean;
  url: string | null;
  privateRemote: boolean;
  projectBound: boolean;
}

// Arbitrary guest logs may contain unlabelled credentials. Retain only known constant
// error summaries, never the raw message, sourceId, URL, stack or path.
export function redactPreviewError(message: unknown): string {
  if (typeof message !== "string") return "Preview console error observed; details redacted.";
  const bounded = message.slice(0, 4096);
  const classes = [
    "TypeError",
    "ReferenceError",
    "SyntaxError",
    "RangeError",
    "URIError",
    "EvalError",
  ];
  const kind = classes.find((name) => new RegExp(`\\b${name}\\b`).test(bounded)) ?? "Error";
  const summaries: readonly [RegExp, string][] = [
    [/Cannot read properties of (undefined|null)/i, "Cannot read properties of a missing value"],
    [/Failed to fetch|ERR_CONNECTION_REFUSED/i, "Network request failed"],
    [/Hydration failed|hydration mismatch/i, "Hydration mismatch"],
    [/Module not found|Failed to resolve import/i, "Module resolution failed"],
    [/Unexpected token/i, "Unexpected token"],
    [/is not defined/i, "Undefined reference"],
  ];
  const summary =
    summaries.find(([pattern]) => pattern.test(bounded))?.[1] ?? "Console error observed";
  return `${kind}: ${summary}. Details redacted.`;
}
function localSupported(state: CollectionState) {
  if (!state.projectBound || state.privateRemote || !state.url) return false;
  try {
    const url = new URL(state.url);
    return (
      /^https?:$/.test(url.protocol) && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    );
  } catch {
    return false;
  }
}
export function attachPreviewErrorEvidence(
  guest: PreviewConsoleGuest,
  scope: PreviewErrorScope,
  getState: () => CollectionState,
  now: () => number = Date.now,
) {
  const owner = openEvidence(scope);
  let disposed = false;
  const refresh = () => {
    if (disposed) return;
    const state = getState();
    if (!localSupported(state))
      owner.update({
        availability: "unavailable",
        reason:
          "PREVIEW_ERROR_EVIDENCE_UNSUPPORTED: Only this local Electron web-project preview is supported.",
      });
    else
      owner.update({
        availability: state.presented ? "available" : "paused",
        reason: state.presented
          ? null
          : "PREVIEW_ERROR_EVIDENCE_PAUSED: Hidden previews do not collect; retained observations are historical.",
      });
  };
  const listener: EventListener = (event) => {
    if (disposed) return;
    refresh();
    const state = getState();
    if (!state.presented || !localSupported(state)) return;
    // Electron's installed ConsoleMessageEvent defines levels 0..3; 3 is error.
    const details = event as Event & { level?: unknown; message?: unknown; line?: unknown };
    if (details.level !== 3) return;
    owner.add({
      observedAt: new Date(now()).toISOString(),
      code: "PREVIEW_CONSOLE_ERROR_OBSERVED",
      message: redactPreviewError(details.message),
      line:
        typeof details.line === "number" &&
        Number.isSafeInteger(details.line) &&
        details.line > 0 &&
        details.line < 1000000
          ? details.line
          : null,
    });
  };
  guest.addEventListener("console-message", listener);
  refresh();
  return {
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      guest.removeEventListener("console-message", listener);
      owner.dispose();
    },
  };
}
