export interface CloseDecision {
  keepRunning: boolean;
  quitting: boolean;
  /** Another main window stays open, so this one may close. */
  otherMainWindows: boolean;
}

/** Closing the last main window hides it; Quit and system shutdown always close. */
export function shouldHideOnClose(input: CloseDecision): boolean {
  return input.keepRunning && !input.quitting && !input.otherMainWindows;
}

export type CloseAction = "close" | "hide" | "quit";

/**
 * A hidden window has no close button, so a request to close it comes from outside: the Windows
 * installer asks the app to close before it replaces it. That request quits.
 */
export function closeAction(input: CloseDecision & { alreadyHidden: boolean }): CloseAction {
  if (!shouldHideOnClose(input)) return "close";
  return input.alreadyHidden ? "quit" : "hide";
}
