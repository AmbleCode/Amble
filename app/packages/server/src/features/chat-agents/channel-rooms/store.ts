import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  ChannelRoomSchema,
  type ChannelRoom,
  type ChannelRoomSurface,
} from "@getpaseo/protocol/channel-rooms";
import { writePrivateFileAtomic } from "../../../server/private-files.js";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_ROOMS = 256;
const State = z.object({
  version: z.literal(1),
  rooms: z.record(z.string(), ChannelRoomSchema),
});
type State = z.infer<typeof State>;

export interface ChannelRoomAddress {
  surface: ChannelRoomSurface;
  connectionId: string;
  channelId: string;
}
const keyOf = (address: ChannelRoomAddress) =>
  JSON.stringify([address.surface, address.connectionId, address.channelId]);

export class ChannelRoomError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "ChannelRoomError";
  }
}

/**
 * A private file of its own, so an older host still reads every file it knows about. `cache` is for
 * the one writer: it then reads the file once, so a message is not delayed by the disk.
 */
export function createChannelRoomStore(
  directory: string,
  options: { onInvalid?: () => void; cache?: boolean } = {},
) {
  let cached: State | undefined;
  const file = path.join(directory, "rooms.json");
  let tail: Promise<unknown> = Promise.resolve();

  async function read(): Promise<State> {
    try {
      if ((await stat(file)).size > MAX_BYTES) throw new ChannelRoomError("CHANNEL_ROOM_STATE");
      return State.parse(JSON.parse(await readFile(file, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, rooms: {} };
      options.onInvalid?.();
      throw new ChannelRoomError("CHANNEL_ROOM_STATE");
    }
  }
  async function load(): Promise<State> {
    if (cached) return cached;
    const state = await read();
    if (options.cache) cached = state;
    return state;
  }

  return {
    /** The writer calls this once before it takes messages. */
    async preload(): Promise<void> {
      await load().catch(() => undefined);
    },
    /** Writer only, after `preload`: never waits, so message order is as it was without rooms. */
    peek(address: ChannelRoomAddress): ChannelRoom | null {
      return cached?.rooms[keyOf(address)] ?? null;
    },
    /** A damaged file reads as "no room": each person keeps a private conversation. */
    async get(address: ChannelRoomAddress): Promise<ChannelRoom | null> {
      try {
        return (await load()).rooms[keyOf(address)] ?? null;
      } catch {
        return null;
      }
    },
    set(address: ChannelRoomAddress, room: ChannelRoom | null): Promise<ChannelRoom | null> {
      const next = tail.then(async () => {
        const state = structuredClone(await load());
        const key = keyOf(address);
        const keepsRoom = (value: ChannelRoom) =>
          value.bots.length > 0 ||
          value.shared ||
          value.whenToSpeak?.mode === "when-needed" ||
          Boolean(value.whenToSpeak?.guidance.trim());
        if (room === null || !keepsRoom(room)) delete state.rooms[key];
        else state.rooms[key] = room;
        if (Object.keys(state.rooms).length > MAX_ROOMS)
          throw new ChannelRoomError("CHANNEL_ROOM_LIMIT");
        await writePrivateFileAtomic(file, JSON.stringify(State.parse(state)));
        if (options.cache) cached = state;
        return state.rooms[key] ?? null;
      });
      tail = next.catch(() => undefined);
      return next;
    },
  };
}
export type ChannelRoomStore = ReturnType<typeof createChannelRoomStore>;

/** Rules the request schema cannot express. */
export function checkChannelRoom(surface: ChannelRoomSurface, room: ChannelRoom): void {
  const names = room.bots.map((bot) => bot.name.toLowerCase());
  if (new Set(names).size !== names.length) throw new ChannelRoomError("CHANNEL_ROOM_NAMES");
  if (room.defaultBot !== null && !names.includes(room.defaultBot.toLowerCase()))
    throw new ChannelRoomError("CHANNEL_ROOM_DEFAULT");
  // Slack carries only the Owner's own messages and already has a default Bot per channel.
  if (surface === "slack" && (room.shared || room.defaultBot !== null))
    throw new ChannelRoomError("CHANNEL_ROOM_SLACK");
}
