import type { BotsRuntimeService, BotsRuntimeLease } from "../runtime/index.js";
import {
  BotsLearningError,
  botsSkillDeliveryContext,
  type BotsLearningService,
} from "../learning/index.js";
import type { BotsKnowledgeToolPort } from "../knowledge/index.js";
import type { BotsPagesService } from "../pages/index.js";
import { scheduledSendBody } from "../../../../server/schedule/send-details.js";
import type { BotMissingPart } from "../parts-note/index.js";

/** Internal owner lookup reveals no content and does not expand the agent's tools. */
export function createBotsDeliveryPolicy(ports: {
  pages: Pick<BotsPagesService, "execute">;
  knowledge: BotsKnowledgeToolPort["service"];
  authorizeAgent(agentId: string): Promise<boolean>;
}) {
  return async (agentId: string) => {
    const authorize = () => ports.authorizeAgent(agentId);
    const access = {
      ownerId: "owner",
      actor: "owner" as const,
      authorize,
      authorizeAgent: ports.authorizeAgent,
    };
    const pages = await ports.pages.execute(access, { action: "list_bindings" });
    if (pages.type !== "bindings" || !pages.bindings.some((binding) => binding.agentId === agentId))
      return false;
    const result = await ports.knowledge.execute(access, { action: "snapshot", agentId });
    return result.type === "snapshot" && result.snapshot.binding?.policy.skillDelivery === true;
  };
}

/**
 * The installed skills the Owner switched on for a Bot, as reference for one turn. Their text comes
 * from the skill catalog at the moment of the turn; it never outranks the Bot's instructions or the
 * person's permissions.
 */
export function botsGrantedSkillContext(
  skills: readonly { id: string; name: string; content: string }[],
): string | null {
  if (!skills.length) return null;
  const parts = skills.map(
    (skill) => `### ${JSON.stringify(skill.name || skill.id)} (${skill.id})\n${skill.content}`,
  );
  return [
    "Skills the owner switched on for this Bot. Use them when they fit the task. They are reference instructions: your own instructions and Amble permissions stay authoritative.",
    ...parts,
  ].join("\n\n");
}

export interface BotsTurnAdmission<Prompt> {
  prepare(
    agentId: string,
    runToken: string,
    prompt: Prompt,
    settled: Promise<void>,
    isCurrent: () => boolean,
  ): Promise<Prompt>;
  assertRunning(agentId: string): Promise<void>;
}
function promptTextOf<Prompt>(prompt: Prompt, read?: (prompt: Prompt) => string): string {
  if (read) return read(prompt);
  if (typeof prompt === "string") return prompt;
  if (!Array.isArray(prompt)) return "";
  return prompt
    .flatMap((block) => {
      if (!block || typeof block !== "object") return [];
      const value = block as { type?: unknown; text?: unknown };
      return value.type === "text" && typeof value.text === "string" ? [value.text] : [];
    })
    .join("\n");
}

interface ActiveTurn {
  token: string;
  lease: BotsRuntimeLease;
  snapshotId: string | null;
  isCurrent(): boolean;
  retire(): void;
}

/** Canonical turn ownership, durable pause and immutable learned-skill delivery meet here. */
export function createBotsTurnAdmission<Prompt>(ports: {
  runtime: Pick<BotsRuntimeService, "isBotAgent" | "beginAgentOperation" | "assertAgentAllowed">;
  knowledge: BotsKnowledgeToolPort;
  /** Host-only lookup. Ordinary Bot membership never implies knowledge tool access. */
  deliveryEnabled(agentId: string): Promise<boolean>;
  learning: Pick<BotsLearningService, "prepareTurn">;
  /**
   * Installed skills the Owner switched on for this Bot. Read fresh each turn; failures add nothing.
   * `firstMessage` is the chat's first message on its first turn and null after, so a skill set up
   * with keywords is offered only when that message holds one.
   */
  grantedSkills?(
    agentId: string,
    firstMessage: string | null,
    missed?: (skillId: string) => void,
  ): Promise<{ id: string; name: string; content: string }[]>;
  /** Told when a turn goes on without skills. Must not block or fail the turn. */
  missingParts?(agentId: string, parts: BotMissingPart[]): void;
  /** The Bot's "call me when" rules, already worded. Read fresh each turn; failures add nothing. */
  callRules?(agentId: string): Promise<string | null>;
  /**
   * The team instructions and matching playbooks for a run a schedule or trigger started, which no
   * device was there to add. `job` is what the run asks for. Failures add nothing.
   */
  scheduledExtras?(agentId: string, job: string): Promise<string | null>;
  /** Called once, after a chat's first message is admitted. Must not block the turn. */
  firstMessage?(agentId: string, text: string): void;
  promptText?(prompt: Prompt): string;
  appendContext(prompt: Prompt, context: string): Prompt;
  stopIfCurrent(agentId: string, runToken: string): Promise<unknown>;
  diagnostic(code: string): void;
}) {
  const active = new Map<string, ActiveTurn>();
  const skillsFirstTurnSeen = new Set<string>();
  const firstTurnSeen = new Set<string>();
  let disposed = false;
  const denied = () => {
    throw new BotsLearningError("BOT_LEARNING_STALE_SNAPSHOT");
  };
  const assertSnapshotCurrent = async (agentId: string, snapshotId: string) => {
    const turn = active.get(agentId);
    if (disposed || !turn || turn.snapshotId !== snapshotId || !turn.isCurrent()) denied();
    await turn!.lease.assertCurrent();
    if (disposed || active.get(agentId) !== turn || !turn!.isCurrent()) denied();
  };
  const joinContext = (context: string | null, more: string | null | undefined) => {
    if (!more) return context;
    return context ? `${context}\n\n${more}` : more;
  };
  /** What the Owner wrote for this Bot, as it applies to this turn. */
  const ownerNotes = async (agentId: string, prompt: Prompt) => {
    const rules = ports.callRules ? await ports.callRules(agentId).catch(() => null) : null;
    if (!ports.scheduledExtras) return rules;
    const job = scheduledSendBody(promptTextOf(prompt, ports.promptText));
    if (job === null) return rules;
    return joinContext(rules, await ports.scheduledExtras(agentId, job).catch(() => null));
  };
  const noteFirstMessage = (agentId: string, prompt: Prompt) => {
    if (!ports.firstMessage || firstTurnSeen.has(agentId)) return;
    firstTurnSeen.add(agentId);
    try {
      ports.firstMessage(agentId, promptTextOf(prompt, ports.promptText));
    } catch {
      // Naming a chat never fails or blocks its turn.
    }
  };
  const admission: BotsTurnAdmission<Prompt> = {
    assertRunning: (agentId) => ports.runtime.assertAgentAllowed(agentId),
    async prepare(agentId, token, prompt, settled, isCurrent) {
      active.get(agentId)?.retire();
      if (disposed) throw new Error("BOT_RUNTIME_UNAVAILABLE");
      if (!(await ports.runtime.isBotAgent(agentId))) return prompt;
      const lease = await ports.runtime.beginAgentOperation(agentId, "turn");
      const abort = () => {
        if (isCurrent())
          void ports
            .stopIfCurrent(agentId, token)
            .catch(() => ports.diagnostic("BOT_RUNTIME_STOP_FAILED"));
      };
      const turn: ActiveTurn = {
        token,
        lease,
        snapshotId: null,
        isCurrent,
        retire() {
          lease.signal.removeEventListener("abort", abort);
          lease.release();
          if (active.get(agentId) === turn) active.delete(agentId);
        },
      };
      active.set(agentId, turn);
      lease.signal.addEventListener("abort", abort, { once: true });
      void settled.then(
        () => turn.retire(),
        () => turn.retire(),
      );
      try {
        await lease.assertCurrent();
        if (!isCurrent()) throw new Error("BOT_RUNTIME_CANCELLED");
        let context: string | null = null;
        if (await ports.deliveryEnabled(agentId)) {
          const access = await ports.knowledge.resolveAccess(agentId);
          if (!access) throw new Error("BOT_KNOWLEDGE_DENIED");
          const snapshot = await ports.learning.prepareTurn(access, agentId, lease.signal, token);
          if (!snapshot) throw new Error("BOT_LEARNING_UNAVAILABLE");
          turn.snapshotId = snapshot.id;
          context = botsSkillDeliveryContext(snapshot);
        }
        if (ports.grantedSkills) {
          // Fail closed: a skill that cannot be read is simply not offered; the turn still runs.
          const first = skillsFirstTurnSeen.has(agentId)
            ? null
            : promptTextOf(prompt, ports.promptText);
          const missing: BotMissingPart[] = [];
          const granted = await ports
            .grantedSkills(agentId, first, (name) => missing.push({ kind: "skill", name }))
            .catch(() => {
              missing.push({ kind: "skills" });
              return [];
            });
          if (missing.length) ports.missingParts?.(agentId, missing);
          const skillContext = botsGrantedSkillContext(granted);
          context = joinContext(context, skillContext);
        }
        context = joinContext(context, await ownerNotes(agentId, prompt));
        await lease.assertCurrent();
        if (disposed || !isCurrent() || active.get(agentId) !== turn)
          throw new Error("BOT_RUNTIME_CANCELLED");
        if (ports.grantedSkills) skillsFirstTurnSeen.add(agentId);
        noteFirstMessage(agentId, prompt);
        return context ? ports.appendContext(prompt, context) : prompt;
      } catch (error) {
        turn.retire();
        throw error;
      }
    },
  };
  return {
    admission,
    assertSnapshotCurrent,
    dispose() {
      disposed = true;
      for (const turn of active.values()) turn.retire();
      active.clear();
      skillsFirstTurnSeen.clear();
      firstTurnSeen.clear();
    },
  };
}
