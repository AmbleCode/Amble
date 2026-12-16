import {
  BotKnowledgeResultSchema,
  type BotKnowledgeRequest,
  type BotKnowledgeResult,
  type BotKnowledgeSnapshot,
  type BotMemoryHistoryEntry,
  type BotMemoryMark,
  type BotResearchCapture,
  type BotSpecialistMemory,
} from "@getpaseo/protocol/bot-knowledge";
import type { ProjectMemoryModel } from "@/features/knowledge-and-memory/project-memory";

export interface BotsKnowledgeTarget {
  serverId: string;
  workspaceId: string;
  agentId: string;
  draftId: string;
  dotId: string;
}
export interface BotsKnowledgeClient {
  request(serverId: string, request: BotKnowledgeRequest): Promise<BotKnowledgeResult>;
  isCurrent(): boolean;
  /** Whether that computer keeps which memories are pinned and archived. */
  curates?(serverId: string): boolean;
}
export interface BotsKnowledgeModelState {
  snapshot: BotKnowledgeSnapshot | null;
  /** Null while unknown, or on a computer that cannot pin or archive. */
  marks: BotMemoryMark[] | null;
  /** Null while unknown, or on a computer without memory history. */
  history: BotMemoryHistoryEntry[] | null;
  busy: boolean;
  error: string | null;
  /** Uncertain writes retain their exact arguments for an explicit retry, never an automatic replay. */
  pending: BotKnowledgeRequest | null;
}
export function botsKnowledgeError(error: unknown): string {
  return error instanceof Error && /^BOT_KNOWLEDGE_[A-Z_]+$/.test(error.message)
    ? error.message
    : "BOT_KNOWLEDGE_UNAVAILABLE";
}
function freezeCreationGeneration(request: BotKnowledgeRequest, generation: number) {
  if (
    (request.action === "save_memory" ||
      request.action === "record_research" ||
      request.action === "propose_learning") &&
    request.generation === undefined
  )
    return { ...request, generation };
  return request;
}
export function createBotsKnowledgeModel(target: BotsKnowledgeTarget, client: BotsKnowledgeClient) {
  let state: BotsKnowledgeModelState = {
    snapshot: null,
    marks: null,
    history: null,
    busy: false,
    error: null,
    pending: null,
  };
  let generation = 0;
  let active = true;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<BotsKnowledgeModelState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const current = (stamp: number) => active && stamp === generation && client.isCurrent();
  const read = async (stamp: number) => {
    const result = BotKnowledgeResultSchema.parse(
      await client.request(target.serverId, { action: "snapshot", agentId: target.agentId }),
    );
    if (!current(stamp)) return;
    if (
      result.type !== "snapshot" ||
      (result.snapshot.binding &&
        (result.snapshot.binding.dotId !== target.dotId ||
          result.snapshot.binding.agentId !== target.agentId))
    )
      throw new Error("BOT_KNOWLEDGE_DENIED");
    publish({ snapshot: result.snapshot });
    await readMarks(stamp);
    await readHistory(stamp);
  };
  // Pins and archive are extra: the records stay readable when they cannot be read.
  const readMarks = async (stamp: number) => {
    if (!client.curates?.(target.serverId)) return;
    const marks = await client
      .request(target.serverId, { action: "list_memory_marks", agentId: target.agentId })
      .then((value) => BotKnowledgeResultSchema.parse(value))
      .catch(() => null);
    if (current(stamp)) publish({ marks: marks?.type === "memory-marks" ? marks.marks : null });
  };
  const readHistory = async (stamp: number) => {
    if (!client.curates?.(target.serverId)) return;
    const history = await client
      .request(target.serverId, { action: "list_memory_history", agentId: target.agentId })
      .then((value) => BotKnowledgeResultSchema.parse(value))
      .catch(() => null);
    if (current(stamp))
      publish({ history: history?.type === "memory-history" ? history.entries : null });
  };
  const execute = async (request: BotKnowledgeRequest) => {
    if (!active || state.busy || !client.isCurrent() || request.agentId !== target.agentId)
      return null;
    const stamp = generation;
    const mutation = ![
      "snapshot",
      "recall_memories",
      "list_skills",
      "read_skill",
      "read_capture",
      "list_memory_history",
      "preview_cleanup",
    ].includes(request.action);
    // Freeze the host generation once. An uncertain exact request never acquires a fresh generation on retry.
    request = freezeCreationGeneration(request, state.snapshot?.generation ?? 0);
    if (state.pending && JSON.stringify(state.pending) !== JSON.stringify(request)) {
      publish({ error: "BOT_KNOWLEDGE_RESULT_UNCERTAIN" });
      return null;
    }
    publish({ busy: true, error: null, ...(mutation ? { pending: request } : {}) });
    try {
      const result = BotKnowledgeResultSchema.parse(await client.request(target.serverId, request));
      if (!current(stamp)) return null;
      if (mutation) publish({ pending: null });
      if (
        ![
          "list_skills",
          "read_skill",
          "read_capture",
          "list_memory_history",
          "recall_memories",
          "preview_cleanup",
        ].includes(request.action)
      )
        await read(stamp);
      return current(stamp) ? result : null;
    } catch (error) {
      if (current(stamp)) publish({ error: botsKnowledgeError(error) });
      return null;
    } finally {
      if (current(stamp)) publish({ busy: false });
    }
  };
  return {
    getSnapshot: () => state,
    isActive: () => active && client.isCurrent(),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    execute,
    async refresh() {
      if (!active || state.busy || !client.isCurrent()) return;
      const stamp = generation;
      publish({ busy: true, error: null });
      try {
        await read(stamp);
      } catch (error) {
        if (current(stamp)) publish({ error: botsKnowledgeError(error) });
      } finally {
        if (current(stamp)) publish({ busy: false });
      }
    },
    retry: () => (state.pending ? execute(state.pending) : Promise.resolve(null)),
    /** Dismiss only a known rejected request; an uncertain write must be resolved with its exact identity. */
    acknowledgeRejected() {
      if (
        !state.busy &&
        state.error &&
        [
          "BOT_KNOWLEDGE_INVALID",
          "BOT_KNOWLEDGE_DENIED",
          "BOT_KNOWLEDGE_CONFLICT",
          "BOT_KNOWLEDGE_NOT_ENROLLED",
          "BOT_KNOWLEDGE_REVIEW_CHANGED",
          "BOT_KNOWLEDGE_LIMIT",
          "BOT_KNOWLEDGE_RETIRED",
        ].includes(state.error)
      )
        publish({ pending: null });
    },
    setActive(value: boolean) {
      generation++;
      active = value;
      publish({ busy: false });
    },
  };
}
export type BotsKnowledgeModel = ReturnType<typeof createBotsKnowledgeModel>;

/** Prefer a target-resolving owner over a static legacy project model after picker changes. */
export async function reviewBotsProjectMemory(
  target: BotsKnowledgeTarget,
  memory: BotSpecialistMemory,
  ports: {
    reviewProjectMemory?(target: BotsKnowledgeTarget, memory: BotSpecialistMemory): Promise<void>;
    projectMemory?: ProjectMemoryModel;
  },
): Promise<"external" | "staged" | "unavailable"> {
  if (memory.deleted || memory.origin.dotId !== target.dotId) return "unavailable";
  if (ports.reviewProjectMemory) {
    await ports.reviewProjectMemory({ ...target }, { ...memory, origin: { ...memory.origin } });
    return "external";
  }
  const legacy = ports.projectMemory;
  return legacy &&
    legacy.getState().conversationId === target.agentId &&
    stageBotsMemoryInProjectBrief(memory, legacy)
    ? "staged"
    : "unavailable";
}

export function researchCaptureMarkdown(capture: BotResearchCapture) {
  return [
    `# ${capture.draft.title}`,
    `Query: ${capture.draft.query}`,
    `Outcome: ${capture.draft.status}`,
    `Reported by canonical Amble agent ${capture.origin.agentId} at ${new Date(capture.origin.createdAt).toISOString()}. Source excerpts are agent-reported reference data.`,
    capture.draft.brief,
    ...capture.draft.sources.map(
      (source, index) => `${index + 1}. ${source.title}\n${source.url}\n${source.excerpt}`,
    ),
    ...capture.draft.limitations.map((limitation) => `Limitation: ${limitation}`),
    capture.draft.errorCode ? `Diagnostic: ${capture.draft.errorCode}` : "",
    `Capture: ${capture.id}; digest: ${capture.digest}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
/** Stage in the real project-brief form; its explicit Save and revision owner retain authority. */
export function stageBotsMemoryInProjectBrief(
  memory: BotSpecialistMemory,
  model: ProjectMemoryModel,
): boolean {
  const state = model.getState();
  if (
    !state.active ||
    !state.visible ||
    state.busy ||
    state.status !== "ready" ||
    state.draft.id ||
    state.draft.title ||
    state.draft.text
  )
    return false;
  const text = `${memory.text}\n\nBots memory ${memory.id}, revision ${memory.revision}; source conversation ${memory.origin.agentId}; saved ${new Date(memory.origin.createdAt).toISOString()}.`;
  if (text.length > 4000 || memory.title.length > 120) return false;
  model.setDraft({ id: null, kind: "decision", title: memory.title, text });
  return model.getState().draft.text === text;
}
