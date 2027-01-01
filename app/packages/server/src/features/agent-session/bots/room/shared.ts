import { randomUUID } from "node:crypto";
import type { BotDocument } from "@getpaseo/protocol/bots";
import {
  ROOM_RECIPIENTS_MAX,
  ROOM_SEND_RATE_MAX,
  ROOM_SEND_RATE_WINDOW_MS,
  BotRoomRequestSchema,
  type BotRoomResult,
  type RoomMemberStatus,
  type RoomMemberStatusState,
} from "@getpaseo/protocol/bot-room";
import {
  ROOM_TRANSCRIPT_PAGE_DEFAULT,
  ROOM_TRANSCRIPT_TEXT_MAX,
  type RoomTranscriptEntry,
  type RoomTranscriptMember,
} from "@getpaseo/protocol/bot-room-transcript";
import { parseAgentMessage } from "../../../../server/agent/agent-messages/index.js";
import { resolveRoom, type Room, type RoomAgentRecord } from "./roster.js";
import { isPassReply, roomPromptText, formatRoomPrompt } from "./prompt.js";
import {
  ROOM_TRANSCRIPT_BUDGET_MS,
  ROOM_TRANSCRIPT_WINDOW,
  handoffTaskText,
  isHandoffNotice,
  type RoomTranscriptPorts,
  type TranscriptRow,
} from "./transcript.js";

const READ_CONCURRENCY = 4;
const RATE_MAP_MAX = 500;

export class RoomError extends Error {
  constructor(readonly code: "DENIED" | "INVALID" | "NOT_FOUND" | "UNAVAILABLE" | "LIMIT") {
    // The session reports `BOT_<FEATURE>_<CODE>` errors to the client unchanged.
    super(`BOT_ROOM_${code}`);
    this.name = "RoomError";
  }
}

export interface RoomSharedPorts extends Omit<RoomTranscriptPorts, "readDocument"> {
  readDocument(): Promise<Pick<BotDocument, "bots" | "projects" | "chats">>;
  /** The Bot's own conversation has a turn running or waiting on the person. */
  isWorking(agentId: string): boolean;
  /** The conversation waits on the person. */
  needsYou?(agentId: string): boolean;
  /** Names the conversation's active run, or null when it has none. */
  activeRun?(agentId: string): string | null;
  /** The person's Stop, as in the Bot's own chat. */
  stopRun?(agentId: string): Promise<void>;
  /** Deliver one Owner room message to one Bot's own conversation. */
  sendToAgent(input: { agentId: string; prompt: string; messageId: string }): Promise<void>;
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

function encodeCursor(candidate: Pick<Candidate, "ms" | "seq" | "agentId">): string {
  return `${candidate.ms}|${candidate.seq}|${candidate.agentId}`;
}
function decodeCursor(raw: string | undefined) {
  if (raw === undefined) return null;
  const match = /^(\d{1,16})\|(\d{1,12})\|(.{1,150})$/.exec(raw);
  if (!match) throw new RoomError("INVALID");
  return { ms: Number(match[1]), seq: Number(match[2]), agentId: match[3]! };
}
/** Newest first: later time, then agent id, then sequence. */
function compare(a: Candidate, b: Candidate): number {
  if (a.ms !== b.ms) return b.ms - a.ms;
  if (a.agentId !== b.agentId) return a.agentId < b.agentId ? 1 : -1;
  return b.seq - a.seq;
}

function statusFromRows(input: {
  rows: readonly TranscriptRow[];
  primaryAgentId: string;
  readable: boolean;
  isWorking(agentId: string): boolean;
  recentlySent: ReadonlySet<string>;
  recentlyFailed: ReadonlySet<string>;
}): RoomMemberStatus {
  if (!input.readable) return "unavailable";
  let promptIndex = -1;
  for (let index = input.rows.length - 1; index >= 0; index -= 1) {
    const item = input.rows[index]!.item;
    if (item.type !== "user_message") continue;
    if (parseAgentMessage(item.text)) continue;
    if (roomPromptText(item.text) !== null) {
      promptIndex = index;
      break;
    }
  }
  if (promptIndex < 0) {
    if (input.recentlyFailed.has(input.primaryAgentId)) return "failed";
    return input.recentlySent.has(input.primaryAgentId) ? "working" : "idle";
  }
  for (let index = input.rows.length - 1; index > promptIndex; index -= 1) {
    const item = input.rows[index]!.item;
    if (item.type !== "assistant_message") continue;
    return isPassReply(item.text) ? "passed" : "answered";
  }
  if (input.recentlySent.has(input.primaryAgentId) || input.isWorking(input.primaryAgentId)) {
    return "working";
  }
  return "failed";
}

async function authorizeMembers(
  ports: RoomSharedPorts,
  members: Room["members"],
  access: { ownerAllowed(): boolean },
): Promise<Map<string, string>> {
  const authorized = new Map<string, string>();
  for (const member of members) {
    for (const agentId of member.agentIds) {
      if (authorized.has(agentId)) continue;
      if (await ports.authorizeAgent(agentId).catch(() => false))
        authorized.set(agentId, member.botId);
    }
  }
  if (!access.ownerAllowed()) throw new RoomError("DENIED");
  return authorized;
}

function memberStates(input: {
  members: Room["members"];
  authorized: Map<string, string>;
  unreadable: Map<string, boolean>;
  rowsByAgent: Map<string, TranscriptRow[]>;
  isWorking(agentId: string): boolean;
  needsYou?(agentId: string): boolean;
  activeRun?(agentId: string): string | null;
  recentlySent: ReadonlySet<string>;
  recentlyFailed: ReadonlySet<string>;
}): { readableMembers: RoomTranscriptMember[]; statuses: RoomMemberStatusState[] } {
  const canRead = (member: Room["members"][number], agentId: string) =>
    input.authorized.get(agentId) === member.botId && !input.unreadable.get(agentId);
  const readableMembers: RoomTranscriptMember[] = input.members.map((member) => ({
    botId: member.botId,
    name: member.name,
    role: member.role,
    readable: member.agentIds.some((agentId) => canRead(member, agentId)),
  }));
  const statuses: RoomMemberStatusState[] = input.members.map((member) => {
    const primaryAgentId = member.agentIds.find((agentId) => canRead(member, agentId));
    if (!primaryAgentId) {
      return { botId: member.botId, status: "unavailable" as RoomMemberStatus };
    }
    // A Bot can be busy in any of its conversations, not only the one the room writes to.
    const own = member.agentIds.filter((agentId) => canRead(member, agentId));
    const waiting = own.find((agentId) => input.needsYou?.(agentId));
    const running = [waiting, ...own].find((agentId) => agentId && input.activeRun?.(agentId));
    const runToken = running ? input.activeRun?.(running) : null;
    return {
      botId: member.botId,
      ...(waiting ? { needsYou: true } : {}),
      ...(runToken ? { runToken } : {}),
      status: statusFromRows({
        rows: input.rowsByAgent.get(primaryAgentId) ?? [],
        primaryAgentId,
        readable: true,
        isWorking: input.isWorking,
        recentlySent: input.recentlySent,
        recentlyFailed: input.recentlyFailed,
      }),
    };
  });
  return { readableMembers, statuses };
}

/**
 * The shared Project room. It reads the same room transcript as ADR-0186 and sends one Owner
 * message to each member Bot's own conversation. Membership grants nothing: every target is
 * authorized again, receives only the Owner's text and a fixed room frame, and keeps its own
 * permissions, memory, connected accounts and budget. Replies never trigger another room send;
 * Bot-to-Bot work still goes through the existing capped hand-off path.
 */
export function createRoomShared(ports: RoomSharedPorts) {
  const now = ports.now ?? Date.now;
  const sends = new Map<string, number[]>();

  function admitSend(projectId: string): boolean {
    const at = now();
    const recent = (sends.get(projectId) ?? []).filter(
      (time) => at - time < ROOM_SEND_RATE_WINDOW_MS,
    );
    if (recent.length >= ROOM_SEND_RATE_MAX) {
      sends.set(projectId, recent);
      return false;
    }
    recent.push(at);
    sends.set(projectId, recent);
    if (sends.size > RATE_MAP_MAX) sends.delete(sends.keys().next().value as string);
    return true;
  }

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
      const sender = agentToBot.get(senderAgentId);
      if (sender) push(row, "handoff", handoffTaskText(text), sender, botId);
    };
    for (const row of rows) {
      const item = row.item;
      if (item.type === "assistant_message") {
        // A PASS line is shown as a passed badge, not as an answer body.
        if (!isPassReply(item.text)) push(row, "reply", item.text, botId, null);
      } else if (item.type === "user_message") {
        const message = parseAgentMessage(item.text);
        if (!message) push(row, "owner", roomPromptText(item.text) ?? item.text, botId, null);
        else if (message.source === null) push(row, "owner", message.text, botId, null);
        else if (message.source.kind === "agent-message")
          fromAgent(row, message.source.agentId, message.text);
      } else if (item.type === "tool_call" && "agentMessage" in item && item.agentMessage) {
        if (item.agentMessage.event === "message")
          fromAgent(row, item.agentMessage.sender.id, item.agentMessage.text);
      } else if (item.type === "notification" && isHandoffNotice(item.message))
        push(row, "notice", item.message, botId, null);
    }
    return out;
  }

  async function snapshot(
    access: { ownerAllowed(): boolean },
    input: {
      projectId: string;
      limit?: number;
      cursor?: string;
      recentlySent?: ReadonlySet<string>;
      recentlyFailed?: ReadonlySet<string>;
    },
  ): Promise<BotRoomResult> {
    if (!access.ownerAllowed()) throw new RoomError("DENIED");
    const limit = input.limit ?? ROOM_TRANSCRIPT_PAGE_DEFAULT;
    const cursor = decodeCursor(input.cursor);
    const recentlySent = input.recentlySent ?? new Set<string>();
    const recentlyFailed = input.recentlyFailed ?? new Set<string>();
    const started = now();

    let room: Room | null;
    let agents: readonly RoomAgentRecord[];
    try {
      const document = await ports.readDocument();
      agents = await ports.agents();
      room = resolveRoom(document, agents, input.projectId);
    } catch {
      throw new RoomError("UNAVAILABLE");
    }
    if (!room) throw new RoomError("NOT_FOUND");
    if (!access.ownerAllowed()) throw new RoomError("DENIED");

    const authorized = await authorizeMembers(ports, room.members, access);

    const rowsByAgent = new Map<string, TranscriptRow[]>();
    const unreadable = new Map<string, boolean>();
    const candidates: Candidate[] = [];
    let windowLimited = room.membersLimited;
    const queue = [...authorized.entries()];
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        if (now() - started > ROOM_TRANSCRIPT_BUDGET_MS) {
          windowLimited = true;
          return;
        }
        const [agentId, botId] = next;
        try {
          const tail = await ports.readTail(agentId, ROOM_TRANSCRIPT_WINDOW);
          if (tail.unavailable) unreadable.set(agentId, true);
          if (tail.hasOlder) windowLimited = true;
          rowsByAgent.set(agentId, tail.rows);
          candidates.push(...toCandidates(room!, agentId, botId, authorized, tail.rows));
        } catch {
          unreadable.set(agentId, true);
          windowLimited = true;
        }
      }
    };
    await Promise.all(Array.from({ length: READ_CONCURRENCY }, worker));

    if (!access.ownerAllowed()) throw new RoomError("DENIED");
    const stillHeld = new Set<string>();
    for (const agentId of new Set(candidates.map((c) => c.agentId)))
      if (await ports.authorizeAgent(agentId).catch(() => false)) stillHeld.add(agentId);
    if (!access.ownerAllowed()) throw new RoomError("DENIED");

    const sorted = candidates.filter((c) => stillHeld.has(c.agentId)).sort(compare);
    const older = cursor
      ? sorted.filter(
          (c) => compare(c, { ...c, ms: cursor.ms, agentId: cursor.agentId, seq: cursor.seq }) > 0,
        )
      : sorted;
    const page = older.slice(0, limit);
    const last = page[page.length - 1];

    const { readableMembers, statuses } = memberStates({
      members: room.members,
      authorized,
      unreadable,
      rowsByAgent,
      isWorking: (agentId) => ports.isWorking(agentId),
      needsYou: ports.needsYou,
      activeRun: ports.activeRun,
      recentlySent,
      recentlyFailed,
    });

    return {
      type: "room",
      projectId: room.projectId,
      entries: page.map((c) => c.entry),
      nextCursor: older.length > limit && last ? encodeCursor(last) : null,
      members: readableMembers,
      statuses,
      windowLimited,
      membersLimited: room.membersLimited,
      recipientsLimited: room.membersLimited || room.members.length > ROOM_RECIPIENTS_MAX,
    };
  }

  async function send(
    access: { ownerAllowed(): boolean },
    projectId: string,
    text: string,
  ): Promise<BotRoomResult> {
    if (!access.ownerAllowed()) throw new RoomError("DENIED");
    if (!admitSend(projectId)) throw new RoomError("LIMIT");

    let document: Pick<BotDocument, "bots" | "projects" | "chats">;
    let agents: readonly RoomAgentRecord[];
    let room: Room | null;
    try {
      document = await ports.readDocument();
      agents = await ports.agents();
      room = resolveRoom(document, agents, projectId);
    } catch {
      throw new RoomError("UNAVAILABLE");
    }
    if (!room) throw new RoomError("NOT_FOUND");
    if (!access.ownerAllowed()) throw new RoomError("DENIED");
    const roomName =
      document.projects.find((project) => project.id === room!.projectId)?.name ?? "";
    const prompt = formatRoomPrompt({ roomName, text });
    const targets = room.members.slice(0, ROOM_RECIPIENTS_MAX);
    const recentlySent = new Set<string>();
    const recentlyFailed = new Set<string>();
    const queue = [...targets];
    const worker = async () => {
      for (let member = queue.shift(); member; member = queue.shift()) {
        const agentId = member.agentIds[0];
        if (!agentId) continue;
        if (!access.ownerAllowed()) throw new RoomError("DENIED");
        if (!(await ports.authorizeAgent(agentId).catch(() => false))) continue;
        try {
          await ports.sendToAgent({ agentId, prompt, messageId: randomUUID() });
          recentlySent.add(agentId);
        } catch {
          // One Bot failing keeps the rest of the room possible; its status reports failed.
          recentlyFailed.add(agentId);
        }
      }
    };
    await Promise.all(Array.from({ length: READ_CONCURRENCY }, worker));
    if (!access.ownerAllowed()) throw new RoomError("DENIED");
    return snapshot(access, { projectId: room.projectId, recentlySent, recentlyFailed });
  }

  async function stop(
    access: { ownerAllowed(): boolean },
    input: { projectId: string; botId: string; runToken: string },
  ): Promise<BotRoomResult> {
    let room: Room | null;
    try {
      room = resolveRoom(await ports.readDocument(), await ports.agents(), input.projectId);
    } catch {
      throw new RoomError("UNAVAILABLE");
    }
    const member = room?.members.find((candidate) => candidate.botId === input.botId);
    if (!room || !member) throw new RoomError("NOT_FOUND");
    for (const agentId of member.agentIds) {
      if (!(await ports.authorizeAgent(agentId).catch(() => false))) continue;
      if (!access.ownerAllowed()) throw new RoomError("DENIED");
      if (ports.activeRun?.(agentId) !== input.runToken) continue;
      await ports.stopRun?.(agentId).catch(() => {
        throw new RoomError("UNAVAILABLE");
      });
      break;
    }
    return snapshot(access, { projectId: room.projectId });
  }

  return {
    async execute(
      access: { ownerAllowed(): boolean },
      rawRequest: unknown,
    ): Promise<BotRoomResult> {
      if (!access.ownerAllowed()) throw new RoomError("DENIED");
      const parsed = BotRoomRequestSchema.safeParse(rawRequest);
      if (!parsed.success) throw new RoomError("INVALID");
      const request = parsed.data;
      if (request.action === "send") return send(access, request.projectId, request.text);
      if (request.action === "stop") return stop(access, request);
      return snapshot(access, {
        projectId: request.projectId,
        ...(request.limit !== undefined ? { limit: request.limit } : {}),
        ...(request.cursor !== undefined ? { cursor: request.cursor } : {}),
      });
    },
  };
}

export type RoomShared = ReturnType<typeof createRoomShared>;
export { formatRoomPrompt, isPassReply, roomPromptText } from "./prompt.js";
