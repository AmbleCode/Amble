import type { RoomMemberStatus, RoomMemberStatusState } from "@getpaseo/protocol/bot-room";
import type {
  RoomTranscriptEntry,
  RoomTranscriptMember,
} from "@getpaseo/protocol/bot-room-transcript";
import type { BotsProject, DotsData } from "../model";
import { projectCoordinatorId } from "../project-board/model";

export type TranscriptFailure = "unavailable" | "denied" | "notFound" | "error";
export type RoomFailure = TranscriptFailure | "limit";

/** Maps the host's `BOT_ROOM_*` code to what the Owner can do about it. */
export function classifyRoomError(error: unknown): RoomFailure {
  const message = error instanceof Error ? error.message : "";
  if (message === "BOT_ROOM_LIMIT") return "limit";
  if (message === "BOT_ROOM_UNAVAILABLE") return "unavailable";
  if (message === "BOT_ROOM_DENIED") return "denied";
  if (message === "BOT_ROOM_NOT_FOUND") return "notFound";
  return "error";
}

/** Maps the host's `BOT_ROOM_TRANSCRIPT_*` code to what the Owner can do about it. */
export function classifyTranscriptError(error: unknown): TranscriptFailure {
  const message = error instanceof Error ? error.message : "";
  if (message === "BOT_ROOM_TRANSCRIPT_UNAVAILABLE") return "unavailable";
  if (message === "BOT_ROOM_TRANSCRIPT_DENIED") return "denied";
  if (message === "BOT_ROOM_TRANSCRIPT_NOT_FOUND") return "notFound";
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

export interface RoomLatestTurn {
  text: string;
  at: string;
  replies: Map<string, RoomTranscriptEntry>;
}

/**
 * The newest Owner message in the room and each Bot's latest reply to it. Host entries arrive
 * newest first; duplicate Owner entries from one room send (one per recipient conversation) are
 * collapsed so the message reads once.
 */
export function latestRoomTurn(entries: readonly RoomTranscriptEntry[]): RoomLatestTurn | null {
  const shown = chronological(entries);
  let ownerIndex = -1;
  for (let index = shown.length - 1; index >= 0; index -= 1) {
    if (shown[index]!.kind === "owner") {
      ownerIndex = index;
      break;
    }
  }
  if (ownerIndex < 0) return null;
  const owner = shown[ownerIndex]!;
  let start = ownerIndex;
  while (start > 0 && shown[start - 1]!.kind === "owner" && shown[start - 1]!.text === owner.text) {
    start -= 1;
  }
  const replies = new Map<string, RoomTranscriptEntry>();
  for (let index = start + 1; index < shown.length; index += 1) {
    const entry = shown[index]!;
    if (entry.kind === "reply") replies.set(entry.botId, entry);
  }
  return { text: owner.text, at: owner.at, replies };
}

/** Hides duplicate Owner entries from one room send while keeping every Bot's entries. */
export function dedupeRoomEntries(entries: readonly RoomTranscriptEntry[]): RoomTranscriptEntry[] {
  const shown = chronological(entries);
  const out: RoomTranscriptEntry[] = [];
  for (const entry of shown) {
    const previous = out[out.length - 1];
    if (
      entry.kind === "owner" &&
      previous?.kind === "owner" &&
      previous.text === entry.text &&
      Math.abs(Date.parse(entry.at) - Date.parse(previous.at)) < 10_000
    ) {
      continue;
    }
    out.push(entry);
  }
  return out;
}

export function statusFor(
  statuses: readonly RoomMemberStatusState[],
  botId: string,
): RoomMemberStatus {
  return statuses.find((row) => row.botId === botId)?.status ?? "idle";
}
