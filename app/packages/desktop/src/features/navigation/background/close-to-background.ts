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
