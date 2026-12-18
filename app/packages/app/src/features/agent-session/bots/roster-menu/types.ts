/** Matches `DotSchema.name`. */
export const RENAME_MAX_LENGTH = 160;

/** What a roster row can ask of the workspace. Each member maps to an existing owner. */
export interface BotRosterActions {
  open(dotId: string): void;
  /** Opens the bot on a fresh composer instead of its latest chat. */
  newTask(dotId: string): void;
  rename(dotId: string, name: string): void;
  /** Whether the bot's chat has a workspace to open. With `viewWorkspace`, the menu offers it. */
  hasWorkspace?(dotId: string): boolean;
  viewWorkspace?(dotId: string): void;
  /** Opens the bot's settings, where the existing mascot picker lives. */
  changePet(dotId: string): void;
  exportBot(dotId: string): void;
  /** Asks for the same confirmation and runs the same guarded removal as bot settings. */
  remove(dotId: string): void;
  /** Whether the bot is pinned to the top of the list on this device. With `togglePin`, the menu offers Pin. */
  isPinned?(dotId: string): boolean;
  togglePin?(dotId: string): void;
  /** Hides the bot from the list on this device. Absent, the menu offers no Hide. */
  hide?(dotId: string): void;
  /**
   * The state of the bot's one schedule, when it has exactly one. With `setSchedulePaused`, the
   * menu offers Pause or Resume; a bot with none, or several, gets neither.
   */
  schedule?(dotId: string): "active" | "paused" | null;
  setSchedulePaused?(dotId: string, paused: boolean): void;
  /** The projects a bot can be added to or removed from. With `assignProject`, the menu offers them. */
  projects?: readonly { id: string; name: string; dotIds: readonly string[] }[];
  assignProject?(dotId: string, projectId: string, assigned: boolean): void;
}
