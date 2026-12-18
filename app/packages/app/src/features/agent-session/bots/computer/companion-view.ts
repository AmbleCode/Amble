import type { ComputerPaneTab } from "./computer-pane-model";

/** The side pane inside a Bot's chat, beside the conversation. */
export type BotsCompanionView =
  | { kind: "computer"; tab: ComputerPaneTab; terminalId?: string }
  | { kind: "files" };

/** A frame request to show one companion view for a Bot's chat. */
export interface BotsCompanionRequest {
  key: string;
  dotId: string;
  view: BotsCompanionView;
}
