import {
  BotSkillCompareRequestSchema,
  SKILL_COMPARE_TASK_MAX,
  type BotSkillCompareResult,
} from "@getpaseo/protocol/bot-skill-compare";
import { ToollessModelError, type ChatModel, type ToollessCall } from "./model-call.js";

const TIMEOUT_MS = 90_000;
const MAX_TASKS_LISTED = 12;

const DRY_RUN = [
  "This is a dry run of a past request, so the person can compare two ways of handling it.",
  "You have no tools. Nothing you write is sent, posted, bought, deleted or done.",
  "Reply with what you would answer. Where the request needs an action, say the steps you would take.",
].join("\n");

export function compareSystemPrompt(skill: string | null): string {
  return skill === null ? DRY_RUN : `${DRY_RUN}\n\nFollow this skill while you do it:\n\n${skill}`;
}

export type BotSkillCompareErrorCode =
  | "BOT_SKILL_COMPARE_DENIED"
  | "BOT_SKILL_COMPARE_INVALID"
  | "BOT_SKILL_COMPARE_MODEL"
  | "BOT_SKILL_COMPARE_UNAVAILABLE";

export class BotSkillCompareError extends Error {
  constructor(readonly code: BotSkillCompareErrorCode) {
    super(code);
    this.name = "BotSkillCompareError";
  }
}

export interface PastRequest {
  text: string;
  at: number;
}

export interface SkillComparePorts {
  /** The chat model of a live agent on this computer, or null. */
  chatModel(agentId: string): Promise<ChatModel | null>;
  /** What the person sent this agent, and its Bot's other chats, oldest first. */
  pastRequests(agentId: string): Promise<readonly PastRequest[]>;
  /** A queued skill change, or null when it is gone or removes the skill. */
  readProposal(
    proposalId: string,
  ): Promise<{ agentId: string; before: string | null; after: string } | null>;
  /** Throws while new model work is stopped. */
  assertRunning(agentId: string): Promise<void>;
  call: ToollessCall;
}

/** Newest first, without repeats, slash commands or one-word messages. */
export function pickTestTasks(rows: readonly PastRequest[]): PastRequest[] {
  const seen = new Set<string>();
  const picked: PastRequest[] = [];
  for (const row of rows.toSorted((a, b) => b.at - a.at)) {
    const text = row.text.trim().slice(0, SKILL_COMPARE_TASK_MAX);
    if (text.length < 12 || text.startsWith("/") || text.startsWith("<") || seen.has(text))
      continue;
    seen.add(text);
    picked.push({ text, at: row.at });
    if (picked.length === MAX_TASKS_LISTED) break;
  }
  return picked;
}

/**
 * Owner-only: tries an old and a new skill text on past requests. It reads no skill from disk,
 * writes nothing and has no approve path. Every reply is one call with no tools.
 */
export function createSkillCompare(ports: SkillComparePorts) {
  return {
    async execute(
      access: { ownerAllowed(): boolean },
      raw: unknown,
    ): Promise<BotSkillCompareResult> {
      const assertOwner = () => {
        if (!access.ownerAllowed()) throw new BotSkillCompareError("BOT_SKILL_COMPARE_DENIED");
      };
      assertOwner();
      const parsed = BotSkillCompareRequestSchema.safeParse(raw);
      if (!parsed.success) throw new BotSkillCompareError("BOT_SKILL_COMPARE_INVALID");
      const request = parsed.data;
      try {
        if (request.action === "proposal") {
          const found = await ports.readProposal(request.proposalId);
          assertOwner();
          if (!found) throw new BotSkillCompareError("BOT_SKILL_COMPARE_UNAVAILABLE");
          return { type: "proposal", ...found };
        }
        const model = await ports.chatModel(request.agentId);
        if (!model) throw new BotSkillCompareError("BOT_SKILL_COMPARE_MODEL");
        if (request.action === "tasks") {
          const tasks = pickTestTasks(await ports.pastRequests(request.agentId));
          assertOwner();
          return { type: "tasks", tasks };
        }
        if (request.action === "estimate") {
          const chars = request.tasks.reduce(
            (sum, task) =>
              sum +
              compareSystemPrompt(request.before).length +
              compareSystemPrompt(request.after).length +
              task.length * 2,
            0,
          );
          return {
            type: "estimate",
            ...model,
            calls: request.tasks.length * 2,
            inputTokens: Math.ceil(chars / 4),
          };
        }
        await ports.assertRunning(request.agentId);
        assertOwner();
        const reply = await ports.call({
          model,
          system: compareSystemPrompt(request.skill),
          user: request.task,
          timeoutMs: TIMEOUT_MS,
        });
        assertOwner();
        return {
          type: "answer",
          text: reply.text.slice(0, 64_000),
          ...(reply.inputTokens === undefined ? {} : { inputTokens: reply.inputTokens }),
          ...(reply.outputTokens === undefined ? {} : { outputTokens: reply.outputTokens }),
        };
      } catch (error) {
        if (error instanceof BotSkillCompareError) throw error;
        if (error instanceof ToollessModelError && error.reason === "model")
          throw new BotSkillCompareError("BOT_SKILL_COMPARE_MODEL");
        throw new BotSkillCompareError("BOT_SKILL_COMPARE_UNAVAILABLE");
      }
    },
  };
}
