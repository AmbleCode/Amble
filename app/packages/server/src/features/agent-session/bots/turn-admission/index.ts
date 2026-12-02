import type { BotsRuntimeService, BotsRuntimeLease } from "../runtime/index.js";
import {
  BotsLearningError,
  botsSkillDeliveryContext,
  type BotsLearningService,
} from "../learning/index.js";
import type { BotsKnowledgeToolPort } from "../knowledge/index.js";
import type { BotsPagesService } from "../pages/index.js";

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
interface ActiveTurn {
  token: string;
  lease: BotsRuntimeLease;
  snapshotId: string | null;
  isCurrent(): boolean;
  retire(): void;
}

/** Canonical turn ownership, durable pause and immutable learned-skill delivery meet here. */
export function createBotsTurnAdmission<Prompt>(ports: {
  runtime: Pick<BotsRuntimeService, "isSongAgent" | "beginAgentOperation" | "assertAgentAllowed">;
  knowledge: BotsKnowledgeToolPort;
  /** Host-only lookup. Ordinary Song membership never implies knowledge tool access. */
  deliveryEnabled(agentId: string): Promise<boolean>;
  learning: Pick<BotsLearningService, "prepareTurn">;
  appendContext(prompt: Prompt, context: string): Prompt;
  stopIfCurrent(agentId: string, runToken: string): Promise<unknown>;
  diagnostic(code: string): void;
}) {
  const active = new Map<string, ActiveTurn>();
  let disposed = false;
  const denied = () => {
    throw new BotsLearningError("SONG_LEARNING_STALE_SNAPSHOT");
  };
  const assertSnapshotCurrent = async (agentId: string, snapshotId: string) => {
    const turn = active.get(agentId);
    if (disposed || !turn || turn.snapshotId !== snapshotId || !turn.isCurrent()) denied();
    await turn!.lease.assertCurrent();
    if (disposed || active.get(agentId) !== turn || !turn!.isCurrent()) denied();
  };
  const admission: BotsTurnAdmission<Prompt> = {
    assertRunning: (agentId) => ports.runtime.assertAgentAllowed(agentId),
    async prepare(agentId, token, prompt, settled, isCurrent) {
      active.get(agentId)?.retire();
      if (disposed) throw new Error("SONG_RUNTIME_UNAVAILABLE");
      if (!(await ports.runtime.isSongAgent(agentId))) return prompt;
      const lease = await ports.runtime.beginAgentOperation(agentId, "turn");
      const abort = () => {
        if (isCurrent())
          void ports
            .stopIfCurrent(agentId, token)
            .catch(() => ports.diagnostic("SONG_RUNTIME_STOP_FAILED"));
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
        if (!isCurrent()) throw new Error("SONG_RUNTIME_CANCELLED");
        let context: string | null = null;
        if (await ports.deliveryEnabled(agentId)) {
          const access = await ports.knowledge.resolveAccess(agentId);
          if (!access) throw new Error("SONG_KNOWLEDGE_DENIED");
          const snapshot = await ports.learning.prepareTurn(access, agentId, lease.signal, token);
          if (!snapshot) throw new Error("SONG_LEARNING_UNAVAILABLE");
          turn.snapshotId = snapshot.id;
          context = botsSkillDeliveryContext(snapshot);
        }
        await lease.assertCurrent();
        if (disposed || !isCurrent() || active.get(agentId) !== turn)
          throw new Error("SONG_RUNTIME_CANCELLED");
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
    },
  };
}
