import { isGenerativeResultTool } from "@getpaseo/protocol/song-generative-results";

/**
 * Whether a tool call is one of a Bot's drawing calls (ADR-0347), under whatever server prefix the
 * provider adds. Kept apart from the cards so the tool-call grouping can ask without loading any UI.
 */
export const isGenerativeToolName = (toolName: string) =>
  isGenerativeResultTool(toolName.split(/__|[.:/]/).pop() ?? toolName);
