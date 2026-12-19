/** The most text one quote sends; a longer selection is cut, never sent whole. */
export const MAX_QUOTE_CHARACTERS = 4000;

export interface QuoteAndAskInput {
  /** The document's path relative to the workspace. */
  path: string;
  /** The passage the person selected. */
  quote: string;
}

/** Cleans a selection for sending: trims it, drops empty selections and bounds its length. */
export function normalizeQuote(selection: string): string | null {
  const trimmed = selection.replace(/\r\n?/g, "\n").trim();
  if (!trimmed) return null;
  return trimmed.length > MAX_QUOTE_CHARACTERS
    ? `${trimmed.slice(0, MAX_QUOTE_CHARACTERS)}…`
    : trimmed;
}

/** The first message of the side chat: the passage and the file it came from, nothing else. */
export function buildQuoteAndAskPrompt(input: QuoteAndAskInput): string {
  const quote = input.quote
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  return `I selected this passage in \`${input.path}\`:\n\n${quote}\n\nSay briefly what this passage means in the document, then wait for my questions about it.`;
}

export interface RecentAgentChoice {
  provider: string;
  model: string | null;
  updatedAt: Date;
  workspaceId?: string;
  archivedAt?: Date | null;
  internal?: boolean;
  background?: boolean;
}

export interface QuoteAndAskModel {
  provider: string;
  model?: string;
}

/**
 * The provider and model the side chat uses: the most recently active agent in this workspace, then
 * the saved default for new chats, then nothing (the caller says no model is available).
 */
export function chooseQuoteAndAskModel(input: {
  agents: readonly RecentAgentChoice[];
  workspaceId: string;
  defaults: { provider?: string; model?: string };
}): QuoteAndAskModel | null {
  // Hermes has no `toSorted`; filter already returns a fresh array to sort in place.
  const recent = input.agents
    .filter(
      (agent) =>
        agent.workspaceId === input.workspaceId &&
        !agent.archivedAt &&
        !agent.background &&
        !agent.internal,
    )
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
  if (recent)
    return { provider: recent.provider, ...(recent.model ? { model: recent.model } : {}) };
  if (input.defaults.provider) {
    return {
      provider: input.defaults.provider,
      ...(input.defaults.model ? { model: input.defaults.model } : {}),
    };
  }
  return null;
}
