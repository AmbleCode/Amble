// Amble's Bot directory model: what each Bot keeps, shown to people and readable by
// other Bots as titles and counts only. Never includes memory text, research briefs,
// proposal content, secret values or credentials. Visibility policy settings are
// deliberately left out (ADR-0435 #9). No Conduit code is used.
import type { BotKnowledgeSnapshot } from "@getpaseo/protocol/bot-knowledge";
import type { DotsData } from "./model";

export interface BotDirectoryKeeps {
  memories: string[];
  research: string[];
  proposals: string[];
  spaces: string[];
  pages: number;
  chats: number;
  computer: string | null;
  model: string | null;
  connectedApps: boolean;
  hasPages: boolean;
}

export interface BotDirectoryEntry {
  id: string;
  name: string;
  keeps: BotDirectoryKeeps;
}

function modelName(binding: { model?: string | null; provider: string } | null | undefined) {
  return binding ? binding.model || binding.provider : null;
}

function computerName(
  serverId: string | undefined,
  hostLabel: ((serverId: string) => string | null | undefined) | undefined,
): string | null {
  if (!serverId) return null;
  return hostLabel ? (hostLabel(serverId) ?? null) : serverId;
}

export function buildBotDirectory(
  data: Pick<DotsData, "dots" | "spaces" | "pages" | "chats">,
  snapshots: ReadonlyMap<string, BotKnowledgeSnapshot>,
  /** The person's name for a computer; falls back to the id only when no resolver is supplied. */
  hostLabel?: (serverId: string) => string | null | undefined,
): BotDirectoryEntry[] {
  const spaceNames = new Map(data.spaces.map((space) => [space.id, space.name.trim()]));
  return data.dots.map((dot) => {
    const snapshot = snapshots.get(dot.id);
    const spaces = new Set<string>();
    if (dot.spaceId && spaceNames.get(dot.spaceId)) spaces.add(spaceNames.get(dot.spaceId)!);
    for (const id of dot.authorizedSpaceIds ?? []) {
      const name = spaceNames.get(id);
      if (name) spaces.add(name);
    }
    const pageSpaces = new Set<string>();
    if (dot.spaceId) pageSpaces.add(dot.spaceId);
    for (const id of dot.authorizedSpaceIds ?? []) pageSpaces.add(id);
    const pages = data.pages.filter((page) => pageSpaces.has(page.spaceId)).length;
    const computer = computerName(dot.computerBinding?.serverId, hostLabel);
    return {
      id: dot.id,
      name: dot.name.trim() || "Unnamed bot",
      keeps: {
        memories:
          snapshot?.memories
            .filter((memory) => memory.enabled && !memory.deleted)
            .map((memory) => memory.title) ?? [],
        research: snapshot
          ? [...(snapshot.latestCapture ? [snapshot.latestCapture] : []), ...snapshot.archive]
              .map((capture) => capture.draft.title)
              .filter((title, index, all) => all.indexOf(title) === index)
          : [],
        proposals:
          snapshot?.proposals
            .filter((proposal) => proposal.decision === "pending")
            .map((proposal) => proposal.title) ?? [],
        spaces: [...spaces],
        pages,
        chats: data.chats.filter((chat) => chat.dotId === dot.id).length,
        computer,
        model: modelName(dot.modelBinding),
        connectedApps: Boolean(dot.policy?.connectedApps),
        hasPages: Boolean(snapshot?.binding),
      },
    };
  });
}

/** A short line per kind, for the directory card. Missing kinds are left out. */
export function directoryLines(entry: BotDirectoryEntry): string[] {
  const lines: string[] = [];
  const { keeps } = entry;
  if (keeps.memories.length > 0)
    lines.push(
      `Memories: ${keeps.memories.slice(0, 3).join(", ")}${keeps.memories.length > 3 ? ` +${keeps.memories.length - 3}` : ""}`,
    );
  if (keeps.research.length > 0) lines.push(`Research: ${keeps.research.slice(0, 2).join(", ")}`);
  if (keeps.proposals.length > 0)
    lines.push(`Waiting to approve: ${keeps.proposals.slice(0, 2).join(", ")}`);
  if (keeps.spaces.length > 0) lines.push(`Spaces: ${keeps.spaces.join(", ")}`);
  if (keeps.pages > 0) lines.push(`${keeps.pages} page${keeps.pages === 1 ? "" : "s"}`);
  if (keeps.chats > 0) lines.push(`${keeps.chats} chat${keeps.chats === 1 ? "" : "s"}`);
  if (keeps.connectedApps) lines.push("Connected apps");
  if (keeps.model) lines.push(`Model: ${keeps.model}`);
  if (keeps.computer) lines.push(`Runs on ${keeps.computer}`);
  return lines;
}
