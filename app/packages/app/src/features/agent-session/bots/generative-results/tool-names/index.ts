import { isGenerativeResultTool } from "@getpaseo/protocol/bot-generative-results";

/**
 * Whether a tool call is one of a Bot's drawing calls (ADR-0347), under whatever server prefix the
 * provider adds. Kept apart from the cards so the tool-call grouping can ask without loading any UI.
 */
export const isGenerativeToolName = (toolName: string) =>
  isGenerativeResultTool(toolName.split(/__|[.:/]/).pop() ?? toolName);

/**
 * Whether a call has a card under its row that has to be on screen: a drawing, or a Bot asking for
 * help in its browser, whose card is how the Owner takes over. A grouped row draws no card.
 */
export const keepsToolCallOutOfGroups = (toolName: string) =>
  isGenerativeToolName(toolName) || /(?:^|__|[.:/])request_browser_help$/.test(toolName);
