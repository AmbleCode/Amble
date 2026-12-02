import type { BotsComputerBinding } from "../model";

interface AutoSelectCatalog {
  workspaces: readonly { id: string }[];
  sources: readonly { available: boolean; source: NonNullable<BotsComputerBinding["source"]> }[];
}

/**
 * What a bot's computer destination should become without anyone choosing it: the workspace its
 * newest chat on this computer runs in, then the first browser the computer offers (the Amble
 * browser first). Returns null when nothing is left to fill, and never replaces a saved choice.
 */
export function autoComputerBinding(input: {
  binding: BotsComputerBinding;
  botWorkspaceId: string | null;
  /** The computer's workspace list; the bot's workspace must be in it to be used. */
  workspaceCatalog: Pick<AutoSelectCatalog, "workspaces"> | null | undefined;
  /** The source list for the selected workspace. */
  catalog: Pick<AutoSelectCatalog, "sources"> | null | undefined;
}): BotsComputerBinding | null {
  const { binding, botWorkspaceId, workspaceCatalog, catalog } = input;
  if (!binding.workspaceId) {
    const known = workspaceCatalog?.workspaces.some((item) => item.id === botWorkspaceId);
    return botWorkspaceId && known ? { ...binding, workspaceId: botWorkspaceId } : null;
  }
  if (binding.source || !catalog) return null;
  const available = catalog.sources.filter((choice) => choice.available);
  const pick = available.find((choice) => choice.source.kind === "device-browser") ?? available[0];
  return pick ? { ...binding, source: pick.source } : null;
}

export interface ChatStartBindingInput {
  /** The bot's saved destination, if any. */
  saved: BotsComputerBinding | null;
  /** The computer the bot's newest chat runs on. */
  serverId: string | null;
  /** The workspace that chat runs in (the bot's hidden background workspace). */
  chatWorkspaceId: string | null;
  /** Browsers the computer offers for the chosen workspace, as the Bot's computer settings list them. */
  browsers(binding: BotsComputerBinding): readonly AutoSelectCatalog["sources"][number][];
}

/**
 * Fills a bot's computer destination as soon as a chat runs, with no panel open. A destination
 * saved for another computer is stale and supplies nothing; a saved workspace or browser on this
 * computer is never replaced. Returns null when nothing is left to fill.
 */
export function autoBindOnChatStart(input: ChatStartBindingInput): BotsComputerBinding | null {
  const { saved, serverId, chatWorkspaceId, browsers } = input;
  if (!serverId) return null;
  const current: BotsComputerBinding =
    saved?.serverId === serverId ? saved : { serverId, workspaceId: null, source: null };
  const workspaceId = current.workspaceId ?? chatWorkspaceId;
  if (!workspaceId) return null;
  let source = current.source;
  if (!source) {
    const available = browsers({ ...current, workspaceId }).filter((choice) => choice.available);
    const pick =
      available.find((choice) => choice.source.kind === "device-browser") ?? available[0];
    source = pick?.source ?? null;
  }
  if (workspaceId === current.workspaceId && source === current.source) return null;
  return { ...current, workspaceId, source };
}
