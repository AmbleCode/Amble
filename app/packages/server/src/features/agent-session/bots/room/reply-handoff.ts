import { createHash } from "node:crypto";
import type { BotDocument } from "@getpaseo/protocol/bots";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import { BotHandoffError } from "../bot-escalation/handoff-policy.js";
import { coordinatorForAgent } from "../coordinator/identity.js";
import { parseReplyMentions, type MentionCandidate, type ReplyMention } from "./mentions.js";
import { resolveRoom, roomsOfBot, type RoomAgentRecord } from "./roster.js";

/** @Name hand-offs started in one room inside one window, over every Bot of the room. */
export const ROOM_MENTION_RATE_MAX = 10;
export const ROOM_MENTION_RATE_WINDOW_MS = 10 * 60_000;
const SEEN_MAX = 500;

type DocumentView = Pick<BotDocument, "bots" | "projects" | "chats">;

export interface ReplyHandoffDeps {
  readDocument(): Promise<DocumentView>;
  agents(): Promise<readonly RoomAgentRecord[]>;
  /**
   * The existing `handoff_to_bot` service, bound to the run that wrote the reply. It owns every
   * decision that matters: Owner authority over both Bots, the allowlist (a Coordinator reaches
   * only its project, a Bot only Bots the Owner lets it reach), depth, per-run and per-exchange
   * caps, duplicates, no hand-back to the asker, the audit row, the stamp the target's own
   * hand-offs inherit and a completion notice that never lets the asker answer a permission
   * request. This module adds no authority of its own.
   */
  handoff(
    callerAgentId: string,
    runId: string,
    request: { targetAgentId: string; task: string },
  ): Promise<unknown>;
  /** A visible line in the sender's own conversation. A failure is ignored. */
  announce(conversationId: string, text: string, level: "info" | "warning"): Promise<void>;
  log(entry: Record<string, unknown>, message: string): void;
  now?(): number;
  /** Whether the room's @Name rate limit is set aside for this sender. */
  unlimited?(agentId: string): Promise<boolean>;
}

export type ReplyHandoffOutcome =
  | { target: string; result: "handed_off" }
  | { target: string; result: "refused"; code: string }
  | { target: string; result: "skipped"; reason: string };

/**
 * Turns `@Name, ...` in a Bot's finished reply into the existing hand-off to that Bot. It runs
 * only for a Bot of a Project room (the host reads the room from the Owner's Bots document), and
 * only reaches Bots of the same room. It never approves, never changes a grant, a mode or a
 * model, and starts no run of its own: the target receives an ordinary hand-off prompt in its own
 * conversation and keeps exactly the grants it already had. A permission request in a chain waits
 * for the Owner like any other.
 */
export function createReplyHandoff(deps: ReplyHandoffDeps) {
  const now = deps.now ?? Date.now;
  const seenRuns = new Set<string>();
  const rate = new Map<string, number[]>();

  const remember = (set: Set<string>, key: string) => {
    set.add(key);
    if (set.size > SEEN_MAX) set.delete(set.values().next().value as string);
  };
  const say = (agentId: string, text: string, level: "info" | "warning" = "warning") =>
    deps.announce(agentId, text, level).catch(() => undefined);

  function admitRate(projectId: string): boolean {
    const at = now();
    const recent = (rate.get(projectId) ?? []).filter((t) => at - t < ROOM_MENTION_RATE_WINDOW_MS);
    if (recent.length >= ROOM_MENTION_RATE_MAX) {
      rate.set(projectId, recent);
      return false;
    }
    recent.push(at);
    rate.set(projectId, recent);
    if (rate.size > SEEN_MAX) rate.delete(rate.keys().next().value as string);
    return true;
  }

  return {
    /** Call once per finished reply. Returns what was done, for tests and logs; never throws. */
    async onReply(input: {
      agentId: string;
      runId: string;
      text: string;
    }): Promise<ReplyHandoffOutcome[]> {
      const { agentId, runId, text } = input;
      // A reply is handed on only against the run that wrote it; with no run known nothing is sent.
      if (!text.includes("@") || !runId) return [];
      // The same reply of the same run is read once; a repeated event does nothing.
      const digest = createHash("sha256").update(text).digest("hex");
      const seen = `${agentId}\n${runId}\n${digest}`;
      if (seenRuns.has(seen)) return [];
      remember(seenRuns, seen);
      try {
        return await dispatch(agentId, runId, text);
      } catch (error) {
        deps.log(
          { code: "CHORDS_ROOM_MENTION_FAILED", agentId, error: String(error) },
          "A room @Name hand-off could not be read",
        );
        return [];
      }
    },
  };

  interface Candidate extends MentionCandidate {
    agentId: string;
    projectId: string;
  }

  /** Only Bots of a room that holds the sender. A name that matches nobody there does nothing. */
  async function candidatesFor(agentId: string): Promise<Map<string, Candidate>> {
    const candidates = new Map<string, Candidate>();
    const document = await deps.readDocument();
    const agents = await deps.agents();
    const self = agents.find((agent) => agent.agentId === agentId && !agent.archived);
    if (!self) return candidates;
    const senderBot =
      readBotAgentDescriptor(self.labels)?.dotId ?? coordinatorForAgent(document, agentId)?.dotId;
    if (!senderBot) return candidates;
    for (const projectId of roomsOfBot(document, senderBot)) {
      const room = resolveRoom(document, agents, projectId);
      for (const member of room?.members ?? []) {
        const target = member.agentIds[0];
        if (member.botId === senderBot || !target || candidates.has(member.botId)) continue;
        candidates.set(member.botId, {
          botId: member.botId,
          name: member.name,
          agentId: target,
          projectId,
        });
      }
    }
    return candidates;
  }

  async function handOne(
    agentId: string,
    runId: string,
    mention: Extract<ReplyMention, { kind: "handoff" }>,
    target: Candidate,
  ): Promise<ReplyHandoffOutcome> {
    if (!(await deps.unlimited?.(agentId)) && !admitRate(target.projectId)) {
      await say(
        agentId,
        "Handoff skipped: this room reached its limit for @Name hand-offs. Wait a few minutes or ask the person.",
      );
      return { target: mention.name, result: "skipped", reason: "rate" };
    }
    try {
      await deps.handoff(agentId, runId, { targetAgentId: target.agentId, task: mention.task });
      await say(
        agentId,
        `Handed the work to ${mention.name} from your @${mention.name} line.`,
        "info",
      );
      return { target: mention.name, result: "handed_off" };
    } catch (error) {
      const code = error instanceof BotHandoffError ? error.code : "BOT_HANDOFF_FAILED";
      // The hand-off service already announced policy refusals and failed deliveries.
      if (code === "BOT_HANDOFF_DENIED" || code === "BOT_HANDOFF_FAILED")
        await say(agentId, `Handoff refused: ${mention.name} is not a Bot you can hand work to.`);
      return { target: mention.name, result: "refused", code };
    }
  }

  async function dispatch(
    agentId: string,
    runId: string,
    text: string,
  ): Promise<ReplyHandoffOutcome[]> {
    const candidates = await candidatesFor(agentId);
    if (candidates.size === 0) return [];
    const parsed = parseReplyMentions(text, [...candidates.values()]);
    if (parsed.mentions.length === 0) return [];
    const outcomes: ReplyHandoffOutcome[] = [];
    if (parsed.dropped > 0)
      await say(
        agentId,
        `Handoff skipped: only ${parsed.mentions.length} @Name hand-offs are sent from one reply; ask the person if more are needed.`,
      );
    for (const mention of parsed.mentions) {
      if (mention.kind === "handoff") {
        outcomes.push(await handOne(agentId, runId, mention, candidates.get(mention.botId)!));
        continue;
      }
      const long = mention.kind === "too_long";
      await say(
        agentId,
        long
          ? `Handoff skipped: the task for ${mention.name} is too long. Shorten it.`
          : `Handoff skipped: more than one Bot in this room is called ${mention.name}.`,
      );
      outcomes.push({
        target: mention.name,
        result: "skipped",
        reason: long ? "too_long" : "ambiguous",
      });
    }
    return outcomes;
  }
}

export type ReplyHandoff = ReturnType<typeof createReplyHandoff>;
