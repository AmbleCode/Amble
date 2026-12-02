import type {
  RoomTranscriptEntry,
  RoomTranscriptMember,
} from "@getpaseo/protocol/song-room-transcript";
import type { BotsProject, DotsData } from "../model";
import { projectCoordinatorId } from "../project-board/model";

export type TranscriptFailure = "unavailable" | "denied" | "notFound" | "error";

/** Maps the host's `SONG_ROOM_TRANSCRIPT_*` code to what the Owner can do about it. */
export function classifyTranscriptError(error: unknown): TranscriptFailure {
  const message = error instanceof Error ? error.message : "";
  if (message === "SONG_ROOM_TRANSCRIPT_UNAVAILABLE") return "unavailable";
  if (message === "SONG_ROOM_TRANSCRIPT_DENIED") return "denied";
  if (message === "SONG_ROOM_TRANSCRIPT_NOT_FOUND") return "notFound";
  return "error";
}

/**
 * The computer that holds the room: the one the Coordinator's newest conversation is on, else the
 * newest conversation of any room Bot. A room that spans computers shows this one's transcript.
 */
export function roomServerId(data: DotsData, project: BotsProject): string | null {
  const coordinator = projectCoordinatorId(project.id);
  const inRoom = new Set([coordinator, ...project.dotIds]);
  const rows = data.chats
    .filter((chat) => inRoom.has(chat.dotId) && chat.serverId)
    .sort(
      (a, b) =>
        Number(b.dotId === coordinator) - Number(a.dotId === coordinator) ||
        b.createdAt - a.createdAt,
    );
  return rows[0]?.serverId ?? null;
}

/** Pages arrive newest first; a chat reads oldest first. Entries are never merged or reordered by name. */
export function chronological(entries: readonly RoomTranscriptEntry[]): RoomTranscriptEntry[] {
  return entries.toReversed();
}

/** Appends an older page without repeating an entry already shown. */
export function appendOlder(
  shown: readonly RoomTranscriptEntry[],
  page: readonly RoomTranscriptEntry[],
): RoomTranscriptEntry[] {
  const seen = new Set(shown.map((entry) => entry.id));
  return [...shown, ...page.filter((entry) => !seen.has(entry.id))];
}

export function unreadableNames(members: readonly RoomTranscriptMember[]): string[] {
  return members.filter((member) => !member.readable).map((member) => member.name);
}
