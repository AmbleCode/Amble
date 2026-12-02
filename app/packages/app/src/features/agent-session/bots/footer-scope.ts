import type { ReactNode } from "react";
import type { SpecialistSettingsGroup } from "./dot-home";
import type { DotChat, DotsData } from "./model";

/** Bot-scoped panel owners supplied by the Bots screen; absent callers have no per-bot panels. */
export interface BotsScopedFooterActions {
  /** Opens Memories & research on its Research tab. */
  knowledgeFor?(dotId: string): void;
  /** Opens Memories & research on its Memories tab. */
  memoriesFor?(dotId: string): void;
  /** Opens the Bot's schedules: pause, resume, run now, edit and delete. */
  schedulesFor?(dotId: string): void;
  responsibilitiesFor?(dotId: string): void;
  /**
   * The open chat's own sections for Bot settings, or null when the bot has no chat on a
   * connected computer.
   */
  /**
   * The Bot's computer settings for the Computer section of Bot settings. `close` closes the
   * settings bar or sheet before the person leaves for a workspace.
   */
  renderComputerFor?(input: { dotId: string; data: DotsData; close(): void }): ReactNode;
  renderConnectedFor?(input: {
    dotId: string;
    data: DotsData;
    compact: boolean;
    openSettings(group: SpecialistSettingsGroup): void;
    openChat(chat: DotChat): void;
  }): ReactNode;
}
