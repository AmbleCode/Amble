import type { BotDocument } from "@getpaseo/protocol/bots";
import {
  ROOM_TRANSCRIPT_PAGE_DEFAULT,
  ROOM_TRANSCRIPT_TEXT_MAX,
  BotRoomTranscriptRequestSchema,
  type RoomTranscriptEntry,
  type BotRoomTranscriptResult,
} from "@getpaseo/protocol/bot-room-transcript";
import type { AgentTimelineItem } from "../../../../server/agent/agent-sdk-types.js";
import { parseAgentMessage } from "../../../../server/agent/agent-messages/index.js";
import { resolveRoom, type Room, type RoomAgentRecord } from "./roster.js";
import { roomPromptText } from "./prompt.js";

/** Messages read from the end of each conversation. Older ones stay in that Bot's own chat. */
export const ROOM_TRANSCRIPT_WINDOW = 200;
/** One read gives up on slow conversations after this long and says the window is limited. */
export const ROOM_TRANSCRIPT_BUDGET_MS = 10_000;
const READ_CONCURRENCY = 4;

export class RoomTranscriptError extends Error {
  constructor(readonly code: "DENIED" | "INVALID" | "NOT_FOUND" | "UNAVAILABLE") {
    // The session reports `BOT_<FEATURE>_<CODE>` errors to the client unchanged.
    super(`BOT_ROOM_TRANSCRIPT_${code}`);
    this.name = "RoomTranscriptError";
  }
}

export interface TranscriptRow {
  seq: number;
  timestamp: string;
  item: AgentTimelineItem;
}

export interface RoomTranscriptPorts {
  /** The Owner's Bots document. A failure is `UNAVAILABLE`, never an empty room. */
  readDocument(): Promise<Pick<BotDocument, "bots" | "projects" | "chats">>;
  agents(): Promise<readonly RoomAgentRecord[]>;
  /**
   * Live Owner authority over this exact conversation (the same check the Bot tools use). A
   * conversation that fails it is neither read nor shown.
   */
  authorizeAgent(agentId: string): Promise<boolean>;
  /**
   * The newest `limit` rows of one conversation without starting or resuming a provider.
   * `unavailable` means the host holds no copy of an unloaded conversation, so it is unknown rather
   * than empty and the Bot is reported as not readable.
   */
  readTail(
    agentId: string,
    limit: number,
  ): Promise<{ rows: TranscriptRow[]; hasOlder: boolean; unavailable?: boolean }>;
  now?(): number;
}

interface Candidate {
  entry: RoomTranscriptEntry;
  agentId: string;
  ms: number;
  seq: number;
}

const clamp = (text: string): { text: string; truncated: boolean } =>
  text.length <= ROOM_TRANSCRIPT_TEXT_MAX
    ? { text, truncated: false }
    : { text: `${text.slice(0, ROOM_TRANSCRIPT_TEXT_MAX)}…`, truncated: true };

/** The task of a host-formatted handoff prompt; any other text is shown as it is. */
export function handoffTaskText(text: string): string {
  if (!text.startsWith("Handoff from ")) return text.trim();
  const task =
    /(?:^|\n)Task: ([\s\S]*?)(?=\n(?:Constraints|Answer as): |\nReply in your own conversation\.|$)/.exec(
      text,
    );
  return (task?.[1] ?? text).trim();
}

/** Notices worth showing the Owner in the shared view: a handoff that did not happen. */
export const isHandoffNotice = (message: string) =>
  /^Handoff (refused|failed|skipped):/.test(message);

function encodeCursor(candidate: Pick<Candidate, "ms" | "seq" | "agentId">): string {
  return `${candidate.ms}|${candidate.seq}|${candidate.agentId}`;
}
function decodeCursor(raw: string | undefined) {
  if (raw === undefined) return null;
  const match = /^(\d{1,16})\|(\d{1,12})\|(.{1,150})$/.exec(raw);
  if (!match) throw new RoomTranscriptError("INVALID");
  return { ms: Number(match[1]), seq: Number(match[2]), agentId: match[3]! };
}
/** Newest first: later time, then agent id, then sequence. */
function compare(a: Candidate, b: Candidate): number {
  if (a.ms !== b.ms) return b.ms - a.ms;
  if (a.agentId !== b.agentId) return a.agentId < b.agentId ? 1 : -1;
  return b.seq - a.seq;
}

/**
 * One transcript for a Project room, merged from the room's own Bots' conversations with each
 * entry attributed. The room, its Bots and the conversations read are decided here from the
 * Owner's Bots document; the request names a project and nothing else. Reading is Owner-only
 * (the session refuses before this is called and `access` is checked again before anything
 * leaves), reads only conversations of Bots in the room that the Owner still holds, only their own
 * messages, a bounded newest window of each, and returns one bounded page. No Bot has a path to
 * this read: it is not a tool.
 */
export function createRoomTranscript(ports: RoomTranscriptPorts) {
  const now = ports.now ?? Date.now;

  function toCandidates(
    room: Room,
    agentId: string,
    botId: string,
    agentToBot: Map<string, string>,
    rows: readonly TranscriptRow[],
  ): Candidate[] {
    const nameOf = (id: string) =>
      room.members.find((member) => member.botId === id)?.name ?? "Bot";
    const out: Candidate[] = [];
    const push = (
      row: TranscriptRow,
      kind: RoomTranscriptEntry["kind"],
      text: string,
      from: string,
      to: string | null,
    ) => {
      if (!text.trim()) return;
      const bounded = clamp(text.trim());
      const ms = Date.parse(row.timestamp);
      out.push({
        agentId,
        seq: row.seq,
        ms: Number.isFinite(ms) ? ms : 0,
        entry: {
          id: `${agentId}:${row.seq}`,
          kind,
          botId: from,
          botName: nameOf(from),
          toBotId: to,
          toBotName: to ? nameOf(to) : null,
          text: bounded.text,
          truncated: bounded.truncated,
          at: row.timestamp,
        },
      });
    };
    const fromAgent = (row: TranscriptRow, senderAgentId: string, text: string) => {
      // A message from an agent outside the room is never shown.
      const sender = agentToBot.get(senderAgentId);
      if (sender) push(row, "handoff", handoffTaskText(text), sender, botId);
    };
    for (const row of rows) {
      const item = row.item;
      if (item.type === "assistant_message") push(row, "reply", item.text, botId, null);
      else if (item.type === "user_message") {
        const message = parseAgentMessage(item.text);
        if (!message) push(row, "owner", roomPromptText(item.text) ?? item.text, botId, null);
        else if (message.source === null) push(row, "owner", message.text, botId, null);
        else if (message.source.kind === "agent-message")
          fromAgent(row, message.source.agentId, message.text);
      } else if (item.type === "tool_call" && "agentMessage" in item && item.agentMessage) {
        // The same delivery after the store has projected it.
        if (item.agentMessage.event === "message")
          fromAgent(row, item.agentMessage.sender.id, item.agentMessage.text);
      } else if (item.type === "notification" && isHandoffNotice(item.message))
        push(row, "notice", item.message, botId, null);
    }
    return out;
  }

  return {
    async read(
      access: { ownerAllowed(): boolean },
      rawRequest: unknown,
    ): Promise<BotRoomTranscriptResult> {
      if (!access.ownerAllowed()) throw new RoomTranscriptError("DENIED");
      const parsed = BotRoomTranscriptRequestSchema.safeParse(rawRequest);
      if (!parsed.success) throw new RoomTranscriptError("INVALID");
      const request = parsed.data;
      const limit = request.limit ?? ROOM_TRANSCRIPT_PAGE_DEFAULT;
      const cursor = decodeCursor(request.cursor);
      const started = now();

      let room: Room | null;
      let agents: readonly RoomAgentRecord[];
      try {
        const document = await ports.readDocument();
        agents = await ports.agents();
        room = resolveRoom(document, agents, request.projectId);
      } catch {
        throw new RoomTranscriptError("UNAVAILABLE");
      }
      if (!room) throw new RoomTranscriptError("NOT_FOUND");
      if (!access.ownerAllowed()) throw new RoomTranscriptError("DENIED");

      // Every conversation of a room Bot that the Owner still holds. Membership adds nothing: a
      // conversation the Owner's authority does not cover is skipped like any other.
      const agentToBot = new Map<string, string>();
      for (const member of room.members)
        for (const agentId of member.agentIds)
          if (!agentToBot.has(agentId) && (await ports.authorizeAgent(agentId).catch(() => false)))
            agentToBot.set(agentId, member.botId);

      const notRead = new Set<string>();
      const candidates: Candidate[] = [];
      let windowLimited = room.membersLimited;
      const queue = [...agentToBot.entries()];
      const worker = async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          if (now() - started > ROOM_TRANSCRIPT_BUDGET_MS) {
            windowLimited = true;
            return;
          }
          const [agentId, botId] = next;
          try {
            const tail = await ports.readTail(agentId, ROOM_TRANSCRIPT_WINDOW);
            if (tail.unavailable) notRead.add(agentId);
            if (tail.hasOlder) windowLimited = true;
            candidates.push(...toCandidates(room!, agentId, botId, agentToBot, tail.rows));
          } catch {
            // One conversation that cannot be read leaves a gap; it never fails the others.
            notRead.add(agentId);
            windowLimited = true;
          }
        }
      };
      await Promise.all(Array.from({ length: READ_CONCURRENCY }, worker));

      // Final fence: authority is read again after the awaits, and a Bot whose conversation the
      // Owner no longer holds drops out of this answer.
      if (!access.ownerAllowed()) throw new RoomTranscriptError("DENIED");
      const stillHeld = new Set<string>();
      for (const agentId of new Set(candidates.map((c) => c.agentId)))
        if (await ports.authorizeAgent(agentId).catch(() => false)) stillHeld.add(agentId);
      if (!access.ownerAllowed()) throw new RoomTranscriptError("DENIED");

      const sorted = candidates.filter((c) => stillHeld.has(c.agentId)).sort(compare);
      const older = cursor
        ? sorted.filter(
            (c) =>
              compare(c, { ...c, ms: cursor.ms, agentId: cursor.agentId, seq: cursor.seq }) > 0,
          )
        : sorted;
      const page = older.slice(0, limit);
      const last = page[page.length - 1];
      return {
        type: "room_transcript",
        projectId: room.projectId,
        entries: page.map((c) => c.entry),
        nextCursor: older.length > limit && last ? encodeCursor(last) : null,
        members: room.members.map((member) => ({
          botId: member.botId,
          name: member.name,
          role: member.role,
          readable: member.agentIds.some(
            (id) => agentToBot.get(id) === member.botId && !notRead.has(id),
          ),
        })),
        windowLimited,
        membersLimited: room.membersLimited,
      };
    },
  };
}

export type RoomTranscript = ReturnType<typeof createRoomTranscript>;
