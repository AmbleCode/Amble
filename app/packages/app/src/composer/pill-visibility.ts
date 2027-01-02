/**
 * The pill types a person can turn off in Settings > Appearance, in the order the row draws them.
 *
 * Not listed, so always shown: the way back to the parent chat, the computer-control Stop, the
 * automatic-continuation notice and the queued-messages toggle. Each is a control the person
 * would otherwise have no way to reach from the chat.
 *
 * Show or hide per item follows the status bar in VS Code (microsoft/vscode, MIT,
 * src/vs/workbench/browser/parts/statusbar). No code is copied.
 */
export const HIDEABLE_COMPOSER_PILLS = [
  "heartbeats",
  "tasks",
  "subagents",
  "backgroundTasks",
  "plugins",
  "changes",
  "artifacts",
] as const;

export type HideableComposerPill = (typeof HIDEABLE_COMPOSER_PILLS)[number];

export function isHideableComposerPill(value: string): value is HideableComposerPill {
  return (HIDEABLE_COMPOSER_PILLS as readonly string[]).includes(value);
}

/** The stored list of hidden types with one type switched. */
export function setComposerPillShown(
  hidden: readonly HideableComposerPill[],
  pill: HideableComposerPill,
  shown: boolean,
): HideableComposerPill[] {
  return HIDEABLE_COMPOSER_PILLS.filter((candidate) =>
    candidate === pill ? !shown : hidden.includes(candidate),
  );
}
