import type { SongBotDocument } from "@getpaseo/protocol/song-bots";

/**
 * Bots belong to one computer, as workspaces do. Only that computer adds, changes or removes a row
 * on this device, and only it is sent this device's edits to it. A copy of the row held by another
 * computer is ignored: it is neither shown over the owner's nor deleted.
 */
export type Collection = "bots" | "spaces" | "projects" | "chats";
type Row = SongBotDocument[Collection][number];
type Bot = SongBotDocument["bots"][number];

const botHome = (bot: Bot | undefined): string | null =>
  bot?.computerBinding?.serverId ??
  bot?.modelBinding?.serverId ??
  bot?.profileBinding?.serverId ??
  null;

/** The computer a row itself names, or null when it names none. */
export function homeOf(collection: Collection, row: Row, document: SongBotDocument): string | null {
  const homeOfBot = (id: string | undefined) => botHome(document.bots.find((bot) => bot.id === id));
  if (collection === "bots") return botHome(row as Bot);
  if (collection === "chats") {
    const chat = row as SongBotDocument["chats"][number];
    return chat.serverId ?? homeOfBot(chat.dotId);
  }
  if (collection === "spaces") {
    const space = row as SongBotDocument["spaces"][number];
    const user = document.bots.find(
      (bot) => bot.spaceId === space.id || bot.authorizedSpaceIds?.includes(space.id),
    );
    return space.hostBinding?.serverId ?? botHome(user);
  }
  const project = row as SongBotDocument["projects"][number];
  return project.dotIds.map(homeOfBot).find((home) => home !== null) ?? null;
}

export type Owns = (collection: Collection, row: Row, document: SongBotDocument) => boolean;

/**
 * `computers` are the saved computers that keep Bots for this device. `claims` remembers who spoke
 * for a row, so one that names no computer (or loses the Bot it was named by) does not change hands
 * and a deletion is not undone by another computer's leftover copy.
 */
export function createBotsOwnership(ports: {
  computers(): readonly string[];
  claims: Map<string, string>;
  onClaim?(): void;
}) {
  const claim = (key: string, serverId: string) => {
    if (ports.claims.get(key) === serverId) return;
    ports.claims.set(key, serverId);
    ports.onClaim?.();
  };
  return (serverId: string): Owns =>
    (collection, row, document) => {
      const key = `${collection}:${"id" in row ? row.id : row.draftId}`;
      const computers = ports.computers();
      const home = homeOf(collection, row, document);
      if (home && computers.includes(home)) {
        claim(key, home);
        return home === serverId;
      }
      const claimed = ports.claims.get(key);
      if (claimed && computers.includes(claimed)) return claimed === serverId;
      claim(key, serverId);
      return true;
    };
}
