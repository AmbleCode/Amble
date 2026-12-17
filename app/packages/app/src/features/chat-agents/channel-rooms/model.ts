import type { ChannelRoom, ChannelRoomBot } from "@getpaseo/protocol/channel-rooms";

export const emptyChannelRoom = (): ChannelRoom => ({
  bots: [],
  defaultBot: null,
  shared: false,
});

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const roomHasBot = (room: ChannelRoom, name: string) =>
  room.bots.some((bot) => same(bot.name, name));

/** Adding saves the Bot's name and instructions as they are now; removing clears its default. */
export function withRoomBot(room: ChannelRoom, bot: ChannelRoomBot, on: boolean): ChannelRoom {
  const bots = room.bots.filter((entry) => !same(entry.name, bot.name));
  if (on) bots.push({ name: bot.name, instructions: bot.instructions });
  const keptDefault =
    room.defaultBot !== null && bots.some((entry) => same(entry.name, room.defaultBot!));
  return { ...room, bots, defaultBot: keptDefault ? room.defaultBot : null };
}

/** The host's name and length limits, and one entry per name. */
export function roomChoices(
  dots: readonly { name: string; instructions: string }[],
  exclude: string | null = null,
): ChannelRoomBot[] {
  const seen = new Set(exclude ? [exclude.toLowerCase()] : []);
  return dots.flatMap(({ name, instructions }) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 40 || instructions.length > 8_000) return [];
    if (seen.has(trimmed.toLowerCase())) return [];
    seen.add(trimmed.toLowerCase());
    return [{ name: trimmed, instructions }];
  });
}
