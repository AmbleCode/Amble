import { z } from "zod";

/**
 * Per-channel Bots and group conversation for chat apps. `slack` rooms add Bots next to the
 * channel's Bots Slack association; `chat` rooms belong to a Discord, Telegram or other
 * chat-platform connection in General chat.
 */
export const ChannelRoomBotSchema = z.object({
  name: z.string().trim().min(1).max(40),
  instructions: z.string().max(8_000),
});
export const ChannelRoomWhenToSpeakSchema = z
  .object({
    /** Off keeps the channel's existing behavior and ignores unmentioned messages. */
    mode: z.enum(["off", "when-needed"]).default("off"),
    /** Optional Owner guidance for the tool-free classifier on this channel only. */
    guidance: z.string().max(2_000).default(""),
  })
  .strict();
export const ChannelRoomSchema = z.object({
  bots: z.array(ChannelRoomBotSchema).max(8),
  /** Answers a message that names no Bot. Null keeps the channel's ordinary answer. */
  defaultBot: z.string().max(40).nullable(),
  /** Allowed people in one thread share one conversation. Off unless the Owner turns it on. */
  shared: z.boolean(),
  /** Slack: let a tool-free classifier decide whether an unmentioned message needs a reply. */
  whenToSpeak: ChannelRoomWhenToSpeakSchema.optional(),
});
const Id = z.string().min(1).max(160);
export const ChannelRoomsRequestSchema = z.object({
  type: z.literal("channel.agent.rooms.request"),
  requestId: Id,
  surface: z.enum(["slack", "chat"]),
  connectionId: Id,
  channelId: z.string().min(1).max(512),
  /** Absent reads the room, null removes it, a value replaces it. */
  room: ChannelRoomSchema.nullable().optional(),
});
export const ChannelRoomsResponseSchema = z.object({
  type: z.literal("channel.agent.rooms.response"),
  payload: z.object({ requestId: Id, room: ChannelRoomSchema.nullable() }),
});
export type ChannelRoomBot = z.infer<typeof ChannelRoomBotSchema>;
export type ChannelRoomWhenToSpeak = z.infer<typeof ChannelRoomWhenToSpeakSchema>;
export type ChannelRoom = z.infer<typeof ChannelRoomSchema>;
export type ChannelRoomSurface = z.infer<typeof ChannelRoomsRequestSchema>["surface"];
