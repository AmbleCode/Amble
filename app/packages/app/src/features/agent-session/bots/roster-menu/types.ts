/** Matches `DotSchema.name`. */
export const RENAME_MAX_LENGTH = 160;

/** What a roster row can ask of the workspace. Each member maps to an existing owner. */
export interface BotRosterActions {
  open(dotId: string): void;
  /** Opens the bot on a fresh composer instead of its latest chat. */
  newTask(dotId: string): void;
  rename(dotId: string, name: string): void;
  /** Opens the bot's settings, where the existing mascot picker lives. */
  changePet(dotId: string): void;
  exportBot(dotId: string): void;
  /** Asks for the same confirmation and runs the same guarded removal as bot settings. */
  remove(dotId: string): void;
}
