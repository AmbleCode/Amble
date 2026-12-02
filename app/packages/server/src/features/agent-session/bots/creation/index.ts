import {
  SongCreationIntentSchema,
  type SongCreationIntent,
} from "@getpaseo/protocol/song-creation";
import type { SongAgentBinding } from "@getpaseo/protocol/song-pages";
import type { SongKnowledgeBinding } from "@getpaseo/protocol/song-knowledge";
import type { BotsPagesAccess, BotsPagesService } from "../pages/index.js";
import type { BotsKnowledgeService } from "../knowledge/index.js";

export interface BotsCreationPorts {
  pages: Pick<BotsPagesService, "execute">;
  knowledge: Pick<BotsKnowledgeService, "execute">;
}

const samePages = (binding: SongAgentBinding, intent: SongCreationIntent) =>
  binding.dotId === intent.dotId &&
  binding.mode === intent.pageMode &&
  binding.defaultSpaceId === intent.defaultSpaceId &&
  binding.spaceIds.length === intent.spaceIds.length &&
  intent.spaceIds.every((id) => binding.spaceIds.includes(id));
const samePolicy = (binding: SongKnowledgeBinding, intent: SongCreationIntent) =>
  binding.dotId === intent.dotId &&
  Object.entries(intent.policy).every(
    ([key, value]) => binding.policy[key as keyof typeof binding.policy] === value,
  );

/** Called by trusted creation composition, before forwarding a receipt or starting its first prompt. */
export function createBotsInitialAdmission(ports: BotsCreationPorts) {
  return async (
    access: BotsPagesAccess,
    agentId: string,
    raw: SongCreationIntent,
    signal?: AbortSignal,
  ) => {
    const check = async () => {
      if (
        signal?.aborted ||
        access.actor !== "owner" ||
        !(await access.authorize()) ||
        !(await access.authorizeAgent?.(agentId))
      )
        throw new Error("SONG_CREATION_DENIED");
    };
    await check();
    const intent = SongCreationIntentSchema.parse(raw);
    const bindings = await ports.pages.execute(access, { action: "list_bindings" }, signal);
    if (bindings.type !== "bindings") throw new Error("SONG_CREATION_UNAVAILABLE");
    let pageBinding = bindings.bindings.find((row) => row.agentId === agentId);
    if (pageBinding && !samePages(pageBinding, intent)) throw new Error("SONG_CREATION_CONFLICT");
    if (!pageBinding) {
      await check();
      const bound = await ports.pages.execute(
        access,
        {
          action: "bind_agent",
          agentId,
          dotId: intent.dotId,
          spaceIds: intent.spaceIds,
          defaultSpaceId: intent.defaultSpaceId,
          mode: intent.pageMode,
          expectedRevision: 0,
        },
        signal,
      );
      if (bound.type !== "binding") throw new Error("SONG_CREATION_UNAVAILABLE");
      pageBinding = bound.binding;
    }
    const snapshot = await ports.knowledge.execute(access, { action: "snapshot", agentId }, signal);
    if (snapshot.type !== "snapshot") throw new Error("SONG_CREATION_UNAVAILABLE");
    let policy = snapshot.snapshot.binding;
    if (
      policy &&
      (!samePolicy(policy, intent) || policy.pageBindingRevision !== pageBinding.revision)
    )
      throw new Error("SONG_CREATION_CONFLICT");
    if (!policy) {
      await check();
      const bound = await ports.knowledge.execute(
        access,
        { action: "bind_policy", agentId, expectedRevision: 0, policy: intent.policy },
        signal,
      );
      if (bound.type !== "binding") throw new Error("SONG_CREATION_UNAVAILABLE");
      policy = bound.binding;
    }
    // A stale/nonempty history cannot silently turn a requested enrollment into opt-out.
    if (intent.policy.learning && !policy.enrollment.enabled)
      throw new Error("SONG_CREATION_NOT_ENROLLED");
    await check();
    const current = await ports.pages.execute(access, { action: "list_bindings" }, signal);
    const exact =
      current.type === "bindings" && current.bindings.find((row) => row.agentId === agentId);
    if (!exact || exact.revision !== pageBinding.revision || !samePages(exact, intent))
      throw new Error("SONG_CREATION_DENIED");
    await check();
    return { binding: pageBinding, policy };
  };
}
export { createBotsCreationAdmit, type BotsCreationAdmitPorts } from "./admit.js";
export {
  createBotsCreationStep,
  type BotsCreationPlan,
  type BotsCreationRequest,
  type BotsCreationStepPorts,
} from "./session-step.js";
