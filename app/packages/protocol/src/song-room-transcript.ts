import { z } from "zod";

// COMPAT(songRoomTranscript, ADR-0186): one attributed transcript for a Project room, read by the
// Owner from the room's Bots' own conversations. Optional and Owner-only. A host without the
// feature advertises no flag and receives no request; a client without it never sends one. The
// request names a project only: which Bots are in the room, which conversations are read and what
// may be shown are decided on the host, never by this message. A result carries message text the
// Owner already has in each Bot's own conversation, and no credential, grant or path.

export const ROOM_TRANSCRIPT_PAGE_DEFAULT = 30;
export const ROOM_TRANSCRIPT_PAGE_MAX = 50;
export const ROOM_TRANSCRIPT_TEXT_MAX = 4000;
export const ROOM_TRANSCRIPT_CURSOR_MAX = 200;
/** Most Bots read for one room; a larger room reads the first of these and says so. */
export const ROOM_TRANSCRIPT_MEMBERS_MAX = 24;

const idText = z.string().min(1).max(200);

export const SongRoomTranscriptRequestSchema = z.strictObject({
  action: z.literal("read"),
  projectId: idText,
  /** Entries per page, newest first. The host clamps nothing: an over-large value is invalid. */
  limit: z.number().int().min(1).max(ROOM_TRANSCRIPT_PAGE_MAX).optional(),
  /** `nextCursor` of the previous page. Opaque to the client. */
  cursor: z.string().min(1).max(ROOM_TRANSCRIPT_CURSOR_MAX).optional(),
});

export const RoomTranscriptEntryKindSchema = z.enum([
  /** A Bot's reply, shown as "Name: text". */
  "reply",
  /** The Owner's own message to a Bot in the room. */
  "owner",
  /** One Bot handed work to another (a tool call or an @Name in a reply). */
  "handoff",
  /** A host notice in a Bot's conversation about a handoff (delivered, refused, failed). */
  "notice",
]);

export const RoomTranscriptEntrySchema = z.object({
  /** Stable for one message: `<agentId>:<seq>`. */
  id: z.string().min(1).max(300),
  kind: RoomTranscriptEntryKindSchema,
  /** The Bot the entry is attributed to (the sender of a handoff, the author of a reply). */
  botId: idText,
  botName: z.string().max(160),
  /** The Bot a handoff went to, otherwise null. */
  toBotId: idText.nullable(),
  toBotName: z.string().max(160).nullable(),
  text: z.string().max(ROOM_TRANSCRIPT_TEXT_MAX + 1),
  /** The text was cut at the limit; the full message is in that Bot's own conversation. */
  truncated: z.boolean(),
  at: z.string().max(40),
});

export const RoomTranscriptMemberSchema = z.object({
  botId: idText,
  name: z.string().max(160),
  role: z.enum(["coordinator", "member"]),
  /** The Bot has a conversation on this computer that the transcript can read. */
  readable: z.boolean(),
});

export const SongRoomTranscriptResultSchema = z.object({
  type: z.literal("room_transcript"),
  projectId: idText,
  entries: z.array(RoomTranscriptEntrySchema).max(ROOM_TRANSCRIPT_PAGE_MAX),
  /** Pass back as `cursor` for older entries; null when this page reaches the end of what is read. */
  nextCursor: z.string().max(ROOM_TRANSCRIPT_CURSOR_MAX).nullable(),
  members: z.array(RoomTranscriptMemberSchema).max(ROOM_TRANSCRIPT_MEMBERS_MAX + 1),
  /**
   * Only the latest part of each Bot's conversation is read. Older messages are in that Bot's own
   * conversation; the transcript never claims to be complete.
   */
  windowLimited: z.boolean(),
  /** The room has more Bots than the host reads. */
  membersLimited: z.boolean(),
});

export type SongRoomTranscriptRequest = z.infer<typeof SongRoomTranscriptRequestSchema>;
export type RoomTranscriptEntry = z.infer<typeof RoomTranscriptEntrySchema>;
export type RoomTranscriptMember = z.infer<typeof RoomTranscriptMemberSchema>;
export type SongRoomTranscriptResult = z.infer<typeof SongRoomTranscriptResultSchema>;

export const SongRoomTranscriptSessionRequestSchema = z.strictObject({
  type: z.literal("song.room-transcript.request"),
  requestId: z.string().min(1).max(200),
  request: SongRoomTranscriptRequestSchema,
});
export const SongRoomTranscriptSessionResponseSchema = z.strictObject({
  type: z.literal("song.room-transcript.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: SongRoomTranscriptResultSchema.nullable(),
    /** A SONG_ROOM_TRANSCRIPT_* code. Never carries message text. */
    error: z.string().max(80).nullable(),
  }),
});
