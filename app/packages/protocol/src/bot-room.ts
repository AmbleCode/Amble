import { z } from "zod";
import {
  ROOM_TRANSCRIPT_CURSOR_MAX,
  ROOM_TRANSCRIPT_MEMBERS_MAX,
  ROOM_TRANSCRIPT_PAGE_MAX,
  RoomTranscriptEntrySchema,
  RoomTranscriptMemberSchema,
} from "./bot-room-transcript.js";

// COMPAT(botRoom): the shared Project room. One Owner message is delivered to each Bot in
// the room's own conversation; the room never merges access, memory or budgets. Optional and
// Owner-only. A host without the feature advertises no flag and receives no request.

/** Longest room message delivered to each Bot. Longer text is rejected, never truncated. */
export const ROOM_MESSAGE_TEXT_MAX = 4000;
/** Most Bots one room message is delivered to. Members beyond this are reported, not sent. */
export const ROOM_RECIPIENTS_MAX = 12;
/** Most Owner room messages one project can send in the rate window. */
export const ROOM_SEND_RATE_MAX = 6;
export const ROOM_SEND_RATE_WINDOW_MS = 60_000;

const idText = z.string().min(1).max(200);

export const BotRoomReadRequestSchema = z.strictObject({
  action: z.literal("read"),
  projectId: idText,
  limit: z.number().int().min(1).max(ROOM_TRANSCRIPT_PAGE_MAX).optional(),
  cursor: z.string().min(1).max(ROOM_TRANSCRIPT_CURSOR_MAX).optional(),
});

export const BotRoomSendRequestSchema = z.strictObject({
  action: z.literal("send"),
  projectId: idText,
  text: z.string().trim().min(1).max(ROOM_MESSAGE_TEXT_MAX),
});

// COMPAT(botRoomStop): added in 0.2.10. A client sends it only for a status that carries a
// `runToken`, which older hosts never report.
export const BotRoomStopRequestSchema = z.strictObject({
  action: z.literal("stop"),
  projectId: idText,
  botId: idText,
  /** The run the Owner saw. A run that has since ended or been replaced is left alone. */
  runToken: idText,
});

export const BotRoomRequestSchema = z.discriminatedUnion("action", [
  BotRoomReadRequestSchema,
  BotRoomSendRequestSchema,
  BotRoomStopRequestSchema,
]);

export const RoomMemberStatusSchema = z.enum([
  /** The Bot replied to the newest room message. */
  "answered",
  /** The Bot replied PASS to the newest room message. */
  "passed",
  /** The Bot's turn for the newest room message is still running. */
  "working",
  /** The Bot has not been asked in the room's visible window. */
  "idle",
  /** The Bot has no conversation on this computer that the Owner can use. */
  "unavailable",
  /** The room could not deliver the newest message or the turn ended with no reply. */
  "failed",
]);

export const RoomMemberStatusStateSchema = z.object({
  botId: idText,
  status: RoomMemberStatusSchema,
  // Optional beside `status`, not new enum values, so an older client still reads the room.
  /** The Bot is waiting for the person to approve or answer something in its own conversation. */
  needsYou: z.boolean().optional(),
  /** Names the Bot's active run; present only while there is one to stop. */
  runToken: idText.optional(),
});

export const BotRoomResultSchema = z.object({
  type: z.literal("room"),
  projectId: idText,
  entries: z.array(RoomTranscriptEntrySchema).max(ROOM_TRANSCRIPT_PAGE_MAX),
  nextCursor: z.string().max(ROOM_TRANSCRIPT_CURSOR_MAX).nullable(),
  members: z.array(RoomTranscriptMemberSchema).max(ROOM_TRANSCRIPT_MEMBERS_MAX + 1),
  statuses: z.array(RoomMemberStatusStateSchema).max(ROOM_TRANSCRIPT_MEMBERS_MAX),
  windowLimited: z.boolean(),
  membersLimited: z.boolean(),
  /** The room has more Bots than one message reaches. */
  recipientsLimited: z.boolean(),
});

export type BotRoomRequest = z.infer<typeof BotRoomRequestSchema>;
export type BotRoomReadRequest = z.infer<typeof BotRoomReadRequestSchema>;
export type BotRoomSendRequest = z.infer<typeof BotRoomSendRequestSchema>;
export type RoomMemberStatus = z.infer<typeof RoomMemberStatusSchema>;
export type RoomMemberStatusState = z.infer<typeof RoomMemberStatusStateSchema>;
export type BotRoomResult = z.infer<typeof BotRoomResultSchema>;

export const BotRoomSessionRequestSchema = z.strictObject({
  type: z.literal("bot.room.request"),
  requestId: z.string().min(1).max(200),
  request: BotRoomRequestSchema,
});
export const BotRoomSessionResponseSchema = z.strictObject({
  type: z.literal("bot.room.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotRoomResultSchema.nullable(),
    /** A BOT_ROOM_* code. Never carries message text. */
    error: z.string().max(80).nullable(),
  }),
});
